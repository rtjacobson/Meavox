import AuthGate from "@/components/AuthGate";
import ScanFlow from "@/components/ScanFlow";

export default function ScanPage() {
  return (
    <AuthGate message="Sign in to scan a menu. You'll earn 100 points for every menu you publish.">
      <ScanFlow />
    </AuthGate>
  );
}
