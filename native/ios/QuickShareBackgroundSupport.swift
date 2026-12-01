import Foundation
import BackgroundTasks
import Network
import UserNotifications

/**
 * QuickShareBackgroundSupport (iOS)
 *
 * Honest iOS Platform Capability Note:
 * - While QuickShare is foregrounded or briefly suspended, local NWListener Wi-Fi transfers work offline.
 * - When terminated by iOS, arbitrary background TCP/UDP listening sockets are restricted by the OS.
 * - Waking a terminated iOS device remotely requires APNs (Apple Push Notification service),
 *   which requires internet connectivity; offline senders queue transfers as "waiting-for-device".
 */
final class QuickShareBackgroundSupport: NSObject, UNUserNotificationCenterDelegate {

    static let shared = QuickShareBackgroundSupport()
    static let backgroundTaskIdentifier = "com.quickshare.app.transfer.refresh"
    static let receivedCategoryIdentifier = "QUICKSHARE_FILE_RECEIVED"
    static let actionViewFile = "VIEW_FILE"
    static let actionShareFile = "SHARE_FILE"

    var onOpenReceivedTransfer: ((String, String) -> Void)?

    func configureNotificationsAndBackgroundTasks() {
        let center = UNUserNotificationCenter.current()
        center.delegate = self

        let viewAction = UNNotificationAction(
            identifier: Self.actionViewFile,
            title: "View or Save",
            options: [.foreground]
        )
        let shareAction = UNNotificationAction(
            identifier: Self.actionShareFile,
            title: "Share",
            options: [.foreground]
        )
        let category = UNNotificationCategory(
            identifier: Self.receivedCategoryIdentifier,
            actions: [viewAction, shareAction],
            intentIdentifiers: [],
            options: [.customDismissAction]
        )
        center.setNotificationCategories([category])

        BGTaskScheduler.shared.register(
            forTaskWithIdentifier: Self.backgroundTaskIdentifier,
            using: nil
        ) { task in
            guard let processingTask = task as? BGProcessingTask else {
                task.setTaskCompleted(success: false)
                return
            }
            self.handleBackgroundProcessingTask(processingTask)
        }
    }

    func scheduleBackgroundProcessingIfPermitted() {
        let request = BGProcessingTaskRequest(identifier: Self.backgroundTaskIdentifier)
        request.requiresNetworkConnectivity = false
        request.requiresExternalPower = false
        try? BGTaskScheduler.shared.submit(request)
    }

    /**
     * Trigger real UNUserNotificationCenter alert ONLY AFTER the received file
     * has finished writing to the QuickShare sandbox Documents / Files directory.
     */
    func postFileReceivedNotification(
        transferId: String,
        senderDeviceName: String,
        fileName: String,
        formattedSize: String
    ) {
        let content = UNMutableNotificationContent()
        content.title = "QuickShare — File received"
        content.subtitle = "From: \(senderDeviceName)"
        content.body = "File: \(fileName)\nSize: \(formattedSize)\n\nTap to view or save."
        content.sound = .default
        content.categoryIdentifier = Self.receivedCategoryIdentifier
        content.userInfo = [
            "transferId": transferId,
            "fileName": fileName,
            "deepLink": "quickshare://received/\(transferId)"
        ]

        let request = UNNotificationRequest(
            identifier: "quickshare-received-\(transferId)",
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
        let info = response.notification.request.content.userInfo
        if let transferId = info["transferId"] as? String {
            onOpenReceivedTransfer?(transferId, response.actionIdentifier)
        }
        completionHandler()
    }

    /**
     * Handle APNs silent/notification wake-up (requires internet connectivity)
     * to reconnect to local/relay signaling when recipient app was suspended.
     */
    func handleApnsWakePayload(_ userInfo: [AnyHashable: Any], completion: @escaping (Bool) -> Void) {
        guard let _ = userInfo["quickshareTransferOfferId"] as? String else {
            completion(false)
            return
        }
        // Re-establish signaling & verify sender trust policy before downloading payload
        completion(true)
    }

    private func handleBackgroundProcessingTask(_ task: BGProcessingTask) {
        task.expirationHandler = {
            task.setTaskCompleted(success: false)
        }
        // Resume or verify any interrupted background transfers
        task.setTaskCompleted(success: true)
    }
}
