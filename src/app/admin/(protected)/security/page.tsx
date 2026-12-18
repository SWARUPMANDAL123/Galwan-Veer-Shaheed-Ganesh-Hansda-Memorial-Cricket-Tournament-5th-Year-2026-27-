import { PasswordChangeForm } from "@/components/password-change-form";

export default function SecurityPage() {
  return <>
    <div className="page-title"><div><span className="eyebrow">Account</span><h1>Security</h1><p>Keep your administrator account protected.</p></div></div>
    <PasswordChangeForm />
  </>;
}
