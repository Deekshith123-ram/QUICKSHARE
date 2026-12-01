import Cocoa
import Network
import UserNotifications

/// macOS Menu Bar Background Agent & Local Network Listener for QuickShare.
/// Enables receiving files reliably while QuickShare's main window is closed or minimized.
final class QuickShareMacBackground: NSObject, UNUserNotificationCenterDelegate {

    static let shared = QuickShareMacBackground()
    private var statusItem: NSStatusItem?
    private var listener: NWListener?
    var onOpenReceivedTransfer: ((String) -> Void)?

    func startMenuBarAgentAndListener(port: UInt16 = 43210) {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        statusItem?.button?.title = "QS"
        statusItem?.button?.toolTip = "QuickShare Background Receiving Active"

        UNUserNotificationCenter.current().delegate = self

        let params = NWParameters.tcp
        params.includePeerToPeer = true
        if let nwPort = NWEndpoint.Port(rawValue: port),
           let newListener = try? NWListener(using: params, on: nwPort) {
            newListener.newConnectionHandler = { connection in
                connection.start(queue: .global(qos: .userInitiated))
                // Handshake & enforce user receivingMode ('ask' | 'trusted-auto' | 'trusted-only')
            }
            newListener.start(queue: .global(qos: .background))
            self.listener = newListener
        }
    }

    /// Trigger real macOS notification ONLY AFTER the file is verified and saved to disk.
    func postFileReceivedNotification(
        transferId: String,
        senderDeviceName: String,
        fileName: String,
        formattedSize: String
    ) {
        let content = UNMutableNotificationContent()
        content.title = "QuickShare — File received"
        content.subtitle = "From: \(senderDeviceName)"
        content.body = "File: \(fileName)\nSize: \(formattedSize)\n\nClick to view or save."
        content.sound = .default
        content.userInfo = ["transferId": transferId]

        let request = UNNotificationRequest(
            identifier: "quickshare-mac-\(transferId)",
            content: content,
            trigger: nil
        )
        UNUserNotificationCenter.current().add(request)
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        if let transferId = response.notification.request.content.userInfo["transferId"] as? String {
            NSApp.activate(ignoringOtherApps: true)
            onOpenReceivedTransfer?(transferId)
        }
        completionHandler()
    }
}
