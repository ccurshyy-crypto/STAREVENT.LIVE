import { AuctionControllerApp } from '../auction/AuctionControllerApp';

interface AuctionScoreboardStudioViewProps {
  uid: string;
  adminGrantedAccess?: boolean;
  onToast: (msg: string) => void;
}

/**
 * Upgraded STAR EVENT LIVE — Complete Cricket Auction Graphics Rental System.
 * Keeps the same exported component name and props so CricketSuiteApp and all
 * existing website authentication/payments/navigation remain untouched.
 */
export function AuctionScoreboardStudioView({
  uid,
  adminGrantedAccess = false,
  onToast,
}: AuctionScoreboardStudioViewProps) {
  return (
    <AuctionControllerApp
      uid={uid}
      adminGrantedAccess={adminGrantedAccess}
      onToast={onToast}
    />
  );
}
