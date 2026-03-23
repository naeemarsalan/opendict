// Native Opus decoding module.
// Uses libopus (open-source, BSD-licensed) to decode raw Opus frames to WAV.
// Original implementation — no code or binaries from the PLAUD APK.

import Foundation

@objc(OpusDecoderModule)
class OpusDecoderModule: NSObject {

  @objc static func requiresMainQueueSetup() -> Bool {
    return false
  }

  /// Decode an Opus file to WAV format.
  /// For PLAUD devices: raw Opus frames are 20 bytes each, decoding to 80 bytes of
  /// 16-bit PCM per channel at 16kHz.
  @objc func decode(
    _ inputPath: String,
    outputPath: String,
    channels: Int,
    sampleRate: Int,
    isOgg: Bool,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    DispatchQueue.global(qos: .userInitiated).async {
      do {
        let inputData = try Data(contentsOf: URL(fileURLWithPath: inputPath))

        var pcmSamples: [Int16]

        if isOgg {
          // OGG container format — decode using OGG demuxer + Opus decoder
          pcmSamples = try self.decodeOggOpus(data: inputData, channels: channels, sampleRate: sampleRate)
        } else {
          // Raw Opus frames (PLAUD native format)
          // Each frame: 20 bytes compressed → 160 samples (10ms at 16kHz) per channel
          pcmSamples = try self.decodeRawOpusFrames(data: inputData, channels: channels, sampleRate: sampleRate)
        }

        // Write WAV file
        let wavData = self.createWavFile(
          samples: pcmSamples,
          channels: UInt16(channels),
          sampleRate: UInt32(sampleRate)
        )

        try wavData.write(to: URL(fileURLWithPath: outputPath))
        resolve(outputPath)

      } catch {
        reject("OPUS_ERROR", "Opus decoding failed: \(error.localizedDescription)", error)
      }
    }
  }

  /// Decode raw Opus frames (20 bytes each) without OGG container.
  private func decodeRawOpusFrames(data: Data, channels: Int, sampleRate: Int) throws -> [Int16] {
    // Frame size: 20 bytes compressed = 160 samples per channel (10ms at 16kHz)
    let compressedFrameSize = 20
    let samplesPerFrame = 160 * channels

    var allSamples: [Int16] = []
    allSamples.reserveCapacity(data.count / compressedFrameSize * samplesPerFrame)

    // Create Opus decoder
    var error: Int32 = 0
    guard let decoder = opus_decoder_create(Int32(sampleRate), Int32(channels), &error),
          error == 0 else {
      throw NSError(domain: "OpusDecoder", code: Int(error), userInfo: [
        NSLocalizedDescriptionKey: "Failed to create Opus decoder: error \(error)"
      ])
    }
    defer { opus_decoder_destroy(decoder) }

    var offset = 0
    while offset + compressedFrameSize <= data.count {
      let frameData = data.subdata(in: offset..<(offset + compressedFrameSize))
      var pcmBuffer = [Int16](repeating: 0, count: samplesPerFrame)

      let decodedSamples = frameData.withUnsafeBytes { ptr -> Int32 in
        guard let baseAddr = ptr.baseAddress else { return 0 }
        return opus_decode(
          decoder,
          baseAddr.assumingMemoryBound(to: UInt8.self),
          Int32(compressedFrameSize),
          &pcmBuffer,
          Int32(samplesPerFrame / channels),
          0 // no FEC
        )
      }

      if decodedSamples > 0 {
        allSamples.append(contentsOf: pcmBuffer.prefix(Int(decodedSamples) * channels))
      }

      offset += compressedFrameSize
    }

    return allSamples
  }

  /// Decode OGG-containerized Opus data.
  private func decodeOggOpus(data: Data, channels: Int, sampleRate: Int) throws -> [Int16] {
    // For OGG format, we use the same Opus decoder but need to extract
    // Opus packets from the OGG container first.
    // Simplified OGG parser: find Opus packets and decode them.

    var allSamples: [Int16] = []

    var error: Int32 = 0
    guard let decoder = opus_decoder_create(Int32(sampleRate), Int32(channels), &error),
          error == 0 else {
      throw NSError(domain: "OpusDecoder", code: Int(error), userInfo: [
        NSLocalizedDescriptionKey: "Failed to create Opus decoder"
      ])
    }
    defer { opus_decoder_destroy(decoder) }

    // Parse OGG pages
    var offset = 0
    let maxFrameSamples = 5760 * channels // Max Opus frame at 48kHz

    while offset + 27 <= data.count {
      // OGG page header: "OggS" magic
      let magic = data.subdata(in: offset..<(offset + 4))
      guard magic == Data([0x4F, 0x67, 0x67, 0x53]) else {
        offset += 1
        continue
      }

      let numSegments = Int(data[offset + 26])
      guard offset + 27 + numSegments <= data.count else { break }

      let segmentTable = data.subdata(in: (offset + 27)..<(offset + 27 + numSegments))
      var bodySize = 0
      for i in 0..<numSegments {
        bodySize += Int(segmentTable[i])
      }

      let bodyStart = offset + 27 + numSegments
      guard bodyStart + bodySize <= data.count else { break }

      let body = data.subdata(in: bodyStart..<(bodyStart + bodySize))

      // Skip header packets (first two OGG pages for Opus are headers)
      if body.count > 8 && body.prefix(8) == Data("OpusHead".utf8) {
        offset = bodyStart + bodySize
        continue
      }
      if body.count > 8 && body.prefix(8) == Data("OpusTags".utf8) {
        offset = bodyStart + bodySize
        continue
      }

      // Decode Opus packets from segments
      var segOffset = 0
      var packetData = Data()

      for i in 0..<numSegments {
        let segSize = Int(segmentTable[i])
        packetData.append(body.subdata(in: segOffset..<(segOffset + segSize)))
        segOffset += segSize

        // A segment < 255 bytes terminates the packet
        if segSize < 255 {
          if !packetData.isEmpty {
            var pcmBuffer = [Int16](repeating: 0, count: maxFrameSamples)
            let decoded = packetData.withUnsafeBytes { ptr -> Int32 in
              guard let baseAddr = ptr.baseAddress else { return 0 }
              return opus_decode(
                decoder,
                baseAddr.assumingMemoryBound(to: UInt8.self),
                Int32(packetData.count),
                &pcmBuffer,
                Int32(maxFrameSamples / channels),
                0
              )
            }
            if decoded > 0 {
              allSamples.append(contentsOf: pcmBuffer.prefix(Int(decoded) * channels))
            }
          }
          packetData = Data()
        }
      }

      offset = bodyStart + bodySize
    }

    return allSamples
  }

  /// Create a WAV file from PCM samples.
  private func createWavFile(samples: [Int16], channels: UInt16, sampleRate: UInt32) -> Data {
    let bitsPerSample: UInt16 = 16
    let bytesPerSample = bitsPerSample / 8
    let dataSize = UInt32(samples.count * Int(bytesPerSample))
    let fileSize = 36 + dataSize

    var wav = Data()

    // RIFF header
    wav.append(contentsOf: "RIFF".utf8)
    wav.append(withUnsafeBytes(of: fileSize.littleEndian) { Data($0) })
    wav.append(contentsOf: "WAVE".utf8)

    // fmt chunk
    wav.append(contentsOf: "fmt ".utf8)
    wav.append(withUnsafeBytes(of: UInt32(16).littleEndian) { Data($0) }) // chunk size
    wav.append(withUnsafeBytes(of: UInt16(1).littleEndian) { Data($0) }) // PCM format
    wav.append(withUnsafeBytes(of: channels.littleEndian) { Data($0) })
    wav.append(withUnsafeBytes(of: sampleRate.littleEndian) { Data($0) })
    let byteRate = sampleRate * UInt32(channels) * UInt32(bytesPerSample)
    wav.append(withUnsafeBytes(of: byteRate.littleEndian) { Data($0) })
    let blockAlign = channels * bytesPerSample
    wav.append(withUnsafeBytes(of: blockAlign.littleEndian) { Data($0) })
    wav.append(withUnsafeBytes(of: bitsPerSample.littleEndian) { Data($0) })

    // data chunk
    wav.append(contentsOf: "data".utf8)
    wav.append(withUnsafeBytes(of: dataSize.littleEndian) { Data($0) })

    // PCM samples
    for sample in samples {
      wav.append(withUnsafeBytes(of: sample.littleEndian) { Data($0) })
    }

    return wav
  }
}

// MARK: - libopus C function declarations
// These reference the open-source libopus library (BSD license), linked via CocoaPods.

@_silgen_name("opus_decoder_create")
func opus_decoder_create(_ fs: Int32, _ channels: Int32, _ error: UnsafeMutablePointer<Int32>?) -> OpaquePointer?

@_silgen_name("opus_decoder_destroy")
func opus_decoder_destroy(_ decoder: OpaquePointer?)

@_silgen_name("opus_decode")
func opus_decode(
  _ decoder: OpaquePointer?,
  _ data: UnsafePointer<UInt8>?,
  _ len: Int32,
  _ pcm: UnsafeMutablePointer<Int16>?,
  _ frameSize: Int32,
  _ decodeFec: Int32
) -> Int32
