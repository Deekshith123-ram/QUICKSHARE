# QuickShare Cross-Platform Discovery & Transfer Protocol

All QuickShare clients (**Android**, **iPhone / iPad**, **Windows**, **Mac**, and **Web**) share one compatible discovery and transfer handshake.

## 1. Dedicated Bluetooth Low Energy (BLE) Identifiers

- **Service UUID**: `9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d`
- **Device Info Characteristic (`READ`)**: `9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6e`
  - Payload (UTF-8 JSON, `<= 256` bytes):
    ```json
    {
      "deviceId": "uuid-v4",
      "deviceName": "My MacBook",
      "platform": "Mac",
      "pairingCode": "482915",
      "tcpPort": 49152
    }
    ```
- **Handshake Characteristic (`WRITE`)**: `9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6f`
  - Used to exchange the initiator's pairing confirmation token and preferred local endpoint without exposing personal identifiers.

## 2. High-Speed Transport Priority

BLE is strictly used for discovery, identification, and connection negotiation—never for transferring large file payloads.

1. **Direct Wi-Fi / Wi-Fi Direct / Apple AWDL** (`wifi-direct`)
   - Android ↔ Android / Windows: `WifiP2pManager`
   - iPhone ↔ Mac / iPhone: `MultipeerConnectivity` / `Network.framework` (`_quickshare._tcp`)
2. **Local Network Socket** (`local-network`)
   - Same-LAN TCP/TLS stream or WebRTC host-candidate DataChannel
3. **Encrypted WebRTC DataChannel** (`webrtc-p2p`)
   - Cross-platform DTLS-encrypted `RTCDataChannel` (`64 KB` chunked framing)
4. **Secure WebSocket Relay Fallback** (`local-relay`)
   - In-memory chunked relay via `server.ts` `/ws` when NAT/firewall blocks direct peer-to-peer sockets
