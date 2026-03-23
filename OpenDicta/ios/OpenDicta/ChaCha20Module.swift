// Native ChaCha20-Poly1305 encryption module using Apple CryptoKit.
// Original implementation — no code from PLAUD APK.

import Foundation
import CryptoKit

@objc(ChaCha20Module)
class ChaCha20Module: NSObject {

  @objc static func requiresMainQueueSetup() -> Bool {
    return false
  }

  /// Encrypt data using ChaCha20-Poly1305.
  @objc func encrypt(
    _ plaintextBase64: String,
    key keyBase64: String,
    nonce nonceBase64: String,
    ad adBase64: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    do {
      let plaintext = Data(base64Encoded: plaintextBase64)!
      let key = SymmetricKey(data: Data(base64Encoded: keyBase64)!)
      let nonce = try ChaChaPoly.Nonce(data: Data(base64Encoded: nonceBase64)!)
      let ad = Data(base64Encoded: adBase64)!

      let sealedBox = try ChaChaPoly.seal(plaintext, using: key, nonce: nonce, authenticating: ad)
      // Combine ciphertext + tag (no nonce prefix since we manage nonce separately)
      let result = sealedBox.ciphertext + sealedBox.tag
      resolve(result.base64EncodedString())
    } catch {
      reject("ENCRYPT_ERROR", "ChaCha20 encryption failed: \(error.localizedDescription)", error)
    }
  }

  /// Decrypt data using ChaCha20-Poly1305.
  @objc func decrypt(
    _ ciphertextBase64: String,
    key keyBase64: String,
    nonce nonceBase64: String,
    ad adBase64: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    do {
      let combined = Data(base64Encoded: ciphertextBase64)!
      let key = SymmetricKey(data: Data(base64Encoded: keyBase64)!)
      let nonce = try ChaChaPoly.Nonce(data: Data(base64Encoded: nonceBase64)!)
      let ad = Data(base64Encoded: adBase64)!

      // Split into ciphertext and tag (last 16 bytes)
      let ciphertext = combined.prefix(combined.count - 16)
      let tag = combined.suffix(16)

      let sealedBox = try ChaChaPoly.SealedBox(
        nonce: nonce,
        ciphertext: ciphertext,
        tag: tag
      )
      let plaintext = try ChaChaPoly.open(sealedBox, using: key, authenticating: ad)
      resolve(plaintext.base64EncodedString())
    } catch {
      reject("DECRYPT_ERROR", "ChaCha20 decryption failed: \(error.localizedDescription)", error)
    }
  }

  /// Generate an RSA 2048-bit key pair. Returns { publicKeyPem, privateKeyPem }.
  @objc func generateRSAKeyPair(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    let attributes: [CFString: Any] = [
      kSecAttrKeyType: kSecAttrKeyTypeRSA,
      kSecAttrKeySizeInBits: 2048,
    ]

    var error: Unmanaged<CFError>?
    guard let privateKey = SecKeyCreateRandomKey(attributes as CFDictionary, &error) else {
      reject("RSA_ERROR", "Key generation failed: \(error?.takeRetainedValue().localizedDescription ?? "unknown")", nil)
      return
    }

    guard let publicKey = SecKeyCopyPublicKey(privateKey) else {
      reject("RSA_ERROR", "Failed to extract public key", nil)
      return
    }

    guard let privData = SecKeyCopyExternalRepresentation(privateKey, &error) as Data? else {
      reject("RSA_ERROR", "Failed to export private key", nil)
      return
    }
    guard let pubData = SecKeyCopyExternalRepresentation(publicKey, &error) as Data? else {
      reject("RSA_ERROR", "Failed to export public key", nil)
      return
    }

    let privPem = "-----BEGIN RSA PRIVATE KEY-----\n" +
      privData.base64EncodedString(options: .lineLength76Characters) +
      "\n-----END RSA PRIVATE KEY-----"
    let pubPem = "-----BEGIN PUBLIC KEY-----\n" +
      pubData.base64EncodedString(options: .lineLength76Characters) +
      "\n-----END PUBLIC KEY-----"

    resolve(["publicKeyPem": pubPem, "privateKeyPem": privPem])
  }

  /// RSA decrypt using the Security framework.
  @objc func rsaDecrypt(
    _ ciphertextBase64: String,
    privateKeyPem: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    do {
      let ciphertext = Data(base64Encoded: ciphertextBase64)!

      // Strip PEM header/footer and decode
      let pemContent = privateKeyPem
        .replacingOccurrences(of: "-----BEGIN RSA PRIVATE KEY-----", with: "")
        .replacingOccurrences(of: "-----END RSA PRIVATE KEY-----", with: "")
        .replacingOccurrences(of: "-----BEGIN PRIVATE KEY-----", with: "")
        .replacingOccurrences(of: "-----END PRIVATE KEY-----", with: "")
        .replacingOccurrences(of: "\n", with: "")
        .replacingOccurrences(of: "\r", with: "")

      guard let keyData = Data(base64Encoded: pemContent) else {
        reject("RSA_ERROR", "Invalid private key PEM", nil)
        return
      }

      let keyAttributes: [CFString: Any] = [
        kSecAttrKeyType: kSecAttrKeyTypeRSA,
        kSecAttrKeyClass: kSecAttrKeyClassPrivate,
        kSecAttrKeySizeInBits: 2048,
      ]

      var error: Unmanaged<CFError>?
      guard let privateKey = SecKeyCreateWithData(keyData as CFData, keyAttributes as CFDictionary, &error) else {
        reject("RSA_ERROR", "Failed to create private key: \(error?.takeRetainedValue().localizedDescription ?? "unknown")", nil)
        return
      }

      guard let plaintext = SecKeyCreateDecryptedData(
        privateKey,
        .rsaEncryptionPKCS1,
        ciphertext as CFData,
        &error
      ) else {
        reject("RSA_ERROR", "RSA decryption failed: \(error?.takeRetainedValue().localizedDescription ?? "unknown")", nil)
        return
      }

      resolve((plaintext as Data).base64EncodedString())
    } catch {
      reject("RSA_ERROR", "RSA operation failed: \(error.localizedDescription)", error)
    }
  }
}
