import AuthGate from "@/components/AuthGate";
import ProfileView from "@/components/ProfileView";

export const metadata = { title: "Your profile — Meavox" };

export default function ProfilePage() {
  return (
    <AuthGate message="Sign in to see your points, badges, and the Top Contributors board.">
      <ProfileView />
    </AuthGate>
  );
}
