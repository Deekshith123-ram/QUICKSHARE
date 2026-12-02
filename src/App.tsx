import { useEffect, useState } from 'react';
import { DownloadsView } from './components/DownloadsView';
import { IncomingTransferModal } from './components/IncomingTransferModal';
import { InstallPromptCard } from './components/InstallPromptCard';
import { HomeView } from './components/HomeView';
import { Navigation } from './components/Navigation';
import { PairView } from './components/PairView';
import { ReceivedFileDetailModal } from './components/ReceivedFileDetailModal';
import { ReceivedFilesView } from './components/ReceivedFilesView';
import { SettingsView } from './components/SettingsView';
import { TransfersView } from './components/TransfersView';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useQuickShare } from './hooks/useQuickShare';
import { useTheme } from './hooks/useTheme';
import type {
  ActiveTab,
  IncomingTransferOffer,
  PeerDevice,
  TransferHistoryEntry,
} from './types/quickshare';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [focusedOffer, setFocusedOffer] = useState<IncomingTransferOffer | null>(null);
  const [selectedReceivedModal, setSelectedReceivedModal] = useState<{
    entry: TransferHistoryEntry;
    fileId?: string;
  } | null>(null);

  const qs = useQuickShare();
  const pwaInstall = usePWAInstall();
  const { theme, setTheme } = useTheme(qs.settings.theme, (next) =>
    qs.updateSettings({ theme: next })
  );

  // Handle OS notification tap deep-link (?received=<transferId> or SW message)
  useEffect(() => {
    if (!qs.deepLinkedTransferId) return;
    const match =
      qs.history.find((h) => h.id === qs.deepLinkedTransferId && h.direction === 'receive') ||
      qs.history.find((h) => h.direction === 'receive');
    setActiveTab('received');
    if (match) {
      setSelectedReceivedModal({ entry: match });
    }
    qs.clearDeepLinkedTransfer();
  }, [qs.clearDeepLinkedTransfer, qs.deepLinkedTransferId, qs.history]);

  const activeTransfersCount = qs.activeTransfers.filter(
    (t) =>
      t.status === 'pending-approval' ||
      t.status === 'waiting-for-device' ||
      t.status === 'connecting' ||
      t.status === 'transferring' ||
      t.status === 'paused'
  ).length;

  const receivedFilesCount = qs.history.filter((h) => h.direction === 'receive').length;

  const activeOfferModal = focusedOffer || qs.incomingOffers[0] || null;

  const handleSelectPeerForSend = (peer: PeerDevice) => {
    qs.setSelectedRecipientId(peer.id);
    setActiveTab('home');
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] dark:bg-[#0B0E13] text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      <Navigation
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        deviceName={qs.settings.deviceName}
        platform={qs.platform}
        discoveryState={qs.discoveryState}
        activeTransfersCount={activeTransfersCount}
        pendingOffersCount={qs.incomingOffers.length}
        receivedFilesCount={receivedFilesCount}
        theme={theme}
        onChangeTheme={setTheme}
        pwaInstalled={pwaInstall.isInstalled}
        pwaCanPromptNatively={pwaInstall.canPromptNatively}
        isIOSSafari={pwaInstall.isIOSSafari}
        onInstallPWA={pwaInstall.triggerInstall}
        onOpenIOSInstallGuide={pwaInstall.openIOSInstallGuide}
      />

      <main className="flex-1 min-w-0">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 lg:py-8 pb-24 lg:pb-12">
          {activeTab === 'home' ? (
            <HomeView
              deviceName={qs.settings.deviceName}
              platform={qs.platform}
              discoverabilityState={qs.discoverabilityState}
              bluetoothStatus={qs.bluetoothStatus}
              bluetoothDetail={qs.bluetoothDetail}
              isScanning={qs.isScanning}
              pairingCode={qs.pairingCode}
              discoverable={qs.settings.discoverable}
              receivingMode={qs.settings.receivingMode}
              backgroundReceivingEnabled={qs.settings.backgroundReceivingEnabled}
              peers={qs.peers}
              connectedPeers={qs.connectedPeers}
              trustedDevices={qs.trustedDevices}
              selectedFiles={qs.selectedFiles}
              selectedRecipientId={qs.selectedRecipientId}
              activeTransfers={qs.activeTransfers}
              pendingDeliveries={qs.pendingDeliveries}
              incomingOffers={qs.incomingOffers}
              history={qs.history}
              saveDirectoryName={qs.saveDirectoryName}
              connectionError={qs.connectionError}
              onDismissConnectionError={qs.dismissConnectionError}
              onScanNearby={qs.scanNearbyDevices}
              onScanBluetooth={qs.scanBluetoothNearby}
              onToggleDiscoverable={(next) => qs.updateSettings({ discoverable: next })}
              onConnectPeer={qs.requestPairWithPeer}
              onDisconnectPeer={qs.disconnectPeer}
              onAddFiles={qs.addSelectedFiles}
              onRemoveFile={qs.removeSelectedFile}
              onClearFiles={qs.clearSelectedFiles}
              onSelectRecipient={qs.setSelectedRecipientId}
              onSendFiles={(peer) => {
                qs.sendFilesToPeer(peer);
              }}
              onQueuePendingDelivery={(target) => {
                qs.queuePendingDelivery(target);
              }}
              onRetryPendingDelivery={qs.retryPendingDelivery}
              onCancelPendingDelivery={qs.cancelPendingDelivery}
              onCancelTransfer={qs.cancelTransfer}
              onPauseTransfer={qs.pauseTransfer}
              onResumeTransfer={qs.resumeTransfer}
              onRetryTransfer={qs.retryTransfer}
              onDismissTransfer={qs.dismissTransfer}
              onOpenOffer={(offer) => setFocusedOffer(offer)}
              onChooseSaveDirectory={qs.chooseSaveDirectory}
              onNavigateTab={setActiveTab}
              androidApkUrl={pwaInstall.androidApkUrl}
              isNativeApp={pwaInstall.isNativeApp}
              isAndroidBrowser={pwaInstall.installPlatform === 'android'}
            />
          ) : activeTab === 'received' ? (
            <ReceivedFilesView
              history={qs.history}
              incomingOffers={qs.incomingOffers}
              saveDirectoryName={qs.saveDirectoryName}
              getFileBlob={qs.getFileBlob}
              onSelectReceivedEntry={(entry, fileId) =>
                setSelectedReceivedModal({ entry, fileId })
              }
              onOpenOffer={(offer) => setFocusedOffer(offer)}
              onRemoveEntry={qs.removeHistoryEntry}
            />
          ) : activeTab === 'pair' ? (
            <PairView
              deviceName={qs.settings.deviceName}
              platform={qs.platform}
              pairingCode={qs.pairingCode}
              peers={qs.peers}
              trustedDevices={qs.trustedDevices}
              bluetoothStatus={qs.bluetoothStatus}
              bluetoothDetail={qs.bluetoothDetail}
              isScanning={qs.isScanning}
              pairingError={qs.pairingError}
              pairingMessage={qs.pairingMessage}
              onClearFeedback={qs.clearPairingFeedback}
              onRefreshCode={qs.refreshPairingCode}
              onPairByCode={qs.pairWithCode}
              onRequestPair={qs.requestPairWithPeer}
              onDisconnectPeer={qs.disconnectPeer}
              onForgetTrustedDevice={qs.forgetTrustedDevice}
              onScanNearby={qs.scanNearbyDevices}
              onScanBluetooth={qs.scanBluetoothNearby}
              onSelectPeerForSend={handleSelectPeerForSend}
            />
          ) : activeTab === 'transfers' ? (
            <TransfersView
              history={qs.history}
              onOpenFile={qs.openHistoryFile}
              onRemoveEntry={qs.removeHistoryEntry}
              onClearHistory={qs.clearHistory}
            />
          ) : activeTab === 'downloads' ? (
            <DownloadsView />
          ) : (
            <SettingsView
              settings={qs.settings}
              platform={qs.platform}
              signalingMode={qs.signalingMode}
              relaySupported={qs.relaySupported}
              bluetoothStatus={qs.bluetoothStatus}
              bluetoothDetail={qs.bluetoothDetail}
              trustedDevices={qs.trustedDevices}
              saveDirectoryName={qs.saveDirectoryName}
              hasCustomSaveDirectory={qs.hasCustomSaveDirectory}
              notificationPermission={qs.notificationPermission}
              onUpdateSettings={qs.updateSettings}
              onForgetTrustedDevice={qs.forgetTrustedDevice}
              onChooseSaveDirectory={qs.chooseSaveDirectory}
              onResetSaveDirectory={qs.resetSaveDirectory}
              onRequestNotifications={qs.requestNotifications}
              pwaInstalled={pwaInstall.isInstalled}
              isNativeApp={pwaInstall.isNativeApp}
              nativeVerified={pwaInstall.nativeVerified}
              nativeRuntime={pwaInstall.nativeRuntime}
              nativeAppId={pwaInstall.nativeAppId}
              nativeVersion={pwaInstall.nativeVersion}
              isPwaStandalone={pwaInstall.isPwaStandalone}
              pwaCanPromptNatively={pwaInstall.canPromptNatively}
              isIOSSafari={pwaInstall.isIOSSafari}
              androidApkUrl={pwaInstall.androidApkUrl}
              onInstallApp={pwaInstall.triggerInstall}
              onOpenInstallGuide={pwaInstall.openInstallGuide}
            />
          )}
        </div>
      </main>

      <IncomingTransferModal
        offer={activeOfferModal}
        saveDirectoryName={qs.saveDirectoryName}
        onChooseSaveDirectory={qs.chooseSaveDirectory}
        onAccept={async (offer) => {
          setFocusedOffer(null);
          await qs.acceptIncomingOffer(offer);
        }}
        onDecline={(offer) => {
          setFocusedOffer(null);
          qs.declineIncomingOffer(offer);
        }}
        incomingPairPrompt={qs.incomingPairPrompt}
        onRespondPair={qs.respondToPairPrompt}
      />

      <ReceivedFileDetailModal
        entry={selectedReceivedModal?.entry || null}
        selectedFileId={selectedReceivedModal?.fileId}
        getFileBlob={qs.getFileBlob}
        onRemoveEntry={qs.removeHistoryEntry}
        onClose={() => setSelectedReceivedModal(null)}
      />

      <InstallPromptCard
        isInstalled={pwaInstall.isInstalled}
        isNativeApp={pwaInstall.isNativeApp}
        isPwaStandalone={pwaInstall.isPwaStandalone}
        canPromptNatively={pwaInstall.canPromptNatively}
        installPlatform={pwaInstall.installPlatform}
        isIOSSafari={pwaInstall.isIOSSafari}
        isMacSafari={pwaInstall.isMacSafari}
        nativeDownloadUrls={pwaInstall.nativeDownloadUrls}
        isSuggestionVisible={pwaInstall.isSuggestionVisible}
        isGuideOpen={pwaInstall.isGuideOpen}
        isIOSGuideOpen={pwaInstall.isIOSGuideOpen}
        isInstalling={pwaInstall.isInstalling}
        onInstallNow={pwaInstall.triggerInstall}
        onMaybeLater={pwaInstall.dismissSuggestion}
        onOpenGuide={pwaInstall.openInstallGuide}
        onCloseGuide={pwaInstall.closeInstallGuide}
        onCloseIOSGuide={pwaInstall.closeIOSInstallGuide}
        onOpenDownloads={() => setActiveTab('downloads')}
      />
    </div>
  );
}
