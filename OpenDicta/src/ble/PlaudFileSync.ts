// Original file transfer implementation for the PLAUD BLE protocol.
// Manages the full download lifecycle: list, prepare, stream, stop.

import RNFS from 'react-native-fs';
import {PlaudBleManager} from './PlaudBleManager';
import {CMD, EMPTY_PACKAGE_OFFSET} from './constants';
import {
  buildGetFileListPacket,
  buildFileSyncPreparePacket,
  buildSyncFileHeadPacket,
  buildFileSyncStopPacket,
  concatBuffers,
} from './PacketBuilder';
import {
  parseFileListResponse,
  parseFileSyncPrepareResponse,
  parseFileDataPacket,
  isEmptyPackage,
  parseEmptyPackageStatus,
  type FileListEntry,
} from './PacketParser';

type ProgressCallback = (progress: number, bytesTransferred: number) => void;

class PlaudFileSyncImpl {
  private currentSessionId: number | null = null;
  private cancelled = false;

  /**
   * Get the list of files on the connected device.
   */
  async getFileList(fileType: number = 0): Promise<FileListEntry[]> {
    const connection = PlaudBleManager.getConnection();
    if (!connection?.isConnected) {
      throw new Error('Not connected to device');
    }

    const packet = buildGetFileListPacket(fileType);
    const response = await connection.sendCommand(packet, CMD.GET_FILE_LIST);
    return parseFileListResponse(response);
  }

  /**
   * Download a file from the device.
   * Returns the local file path on success.
   */
  async downloadFile(
    recordingId: string,
    fileIndex: number,
    fileType: number,
    onProgress: ProgressCallback,
  ): Promise<string> {
    const connection = PlaudBleManager.getConnection();
    if (!connection?.isConnected) {
      throw new Error('Not connected to device');
    }

    this.cancelled = false;

    // Step 1: Prepare file transfer
    const preparePacket = buildFileSyncPreparePacket(fileType, fileIndex);
    const prepareResponse = await connection.sendCommand(
      preparePacket,
      CMD.FILE_SYNC_PREPARE,
    );
    const {sessionId, fileSize} = parseFileSyncPrepareResponse(prepareResponse);
    this.currentSessionId = sessionId;

    if (fileSize === 0) {
      throw new Error('File is empty');
    }

    // Step 2: Start file data streaming
    const headPacket = buildSyncFileHeadPacket(sessionId, 0, fileSize);

    // Collect file data
    const fileBuffer: Uint8Array[] = [];
    let bytesReceived = 0;
    let expectedOffset = 0;

    const downloadComplete = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('File transfer timed out'));
      }, 300000); // 5 minute timeout for large files

      connection.setFileDataHandler(data => {
        if (this.cancelled) {
          clearTimeout(timeout);
          reject(new Error('Transfer cancelled'));
          return;
        }

        try {
          const packet = parseFileDataPacket(data);

          // Check for end-of-file marker
          if (isEmptyPackage(packet.offset)) {
            const status = parseEmptyPackageStatus(
              data,
              connection.devicePortVersion,
            );
            clearTimeout(timeout);
            if (status === 1) {
              resolve(); // Normal completion
            } else {
              reject(new Error(`Transfer ended with error status: ${status}`));
            }
            return;
          }

          // Check for offset mismatch (packet loss)
          if (packet.offset !== expectedOffset) {
            console.warn(
              `Offset mismatch: expected ${expectedOffset}, got ${packet.offset}. Requesting resend.`,
            );
            // Resume from last good position
            const resendPacket = buildSyncFileHeadPacket(
              sessionId,
              expectedOffset,
              fileSize,
            );
            connection.writeCommand(resendPacket).catch(err => {
              clearTimeout(timeout);
              reject(err);
            });
            return;
          }

          // Accumulate data
          fileBuffer.push(packet.data);
          bytesReceived += packet.data.length;
          expectedOffset = bytesReceived;

          // Report progress
          const progress = Math.min(bytesReceived / fileSize, 1);
          onProgress(progress, bytesReceived);
        } catch (err) {
          clearTimeout(timeout);
          reject(err);
        }
      });
    });

    // Send the start command
    await connection.writeCommand(headPacket);

    // Wait for download to complete
    await downloadComplete;

    // Clean up
    connection.setFileDataHandler(null);

    // Step 3: Send stop command
    const stopPacket = buildFileSyncStopPacket(sessionId, 0);
    await connection.writeCommand(stopPacket).catch(() => {});
    this.currentSessionId = null;

    // Step 4: Save to local file
    const fullData = concatBuffers(...fileBuffer);
    const filePath = `${RNFS.DocumentDirectoryPath}/recordings/${recordingId}.opus`;

    // Ensure directory exists
    await RNFS.mkdir(`${RNFS.DocumentDirectoryPath}/recordings`);

    // Write raw file data
    const base64Data = bytesToBase64Rnfs(fullData);
    await RNFS.writeFile(filePath, base64Data, 'base64');

    return filePath;
  }

  /**
   * Cancel an in-progress sync.
   */
  async cancelSync(): Promise<void> {
    this.cancelled = true;

    if (this.currentSessionId !== null) {
      const connection = PlaudBleManager.getConnection();
      if (connection?.isConnected) {
        const stopPacket = buildFileSyncStopPacket(this.currentSessionId, 1);
        await connection.writeCommand(stopPacket).catch(() => {});
      }
      this.currentSessionId = null;
    }
  }
}

function bytesToBase64Rnfs(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export const PlaudFileSync = new PlaudFileSyncImpl();
