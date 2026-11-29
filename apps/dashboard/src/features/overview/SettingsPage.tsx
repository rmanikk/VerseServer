import { useEffect, useState, type FormEvent } from "react";
import {
  UserRound,
  LockKeyhole,
  ShieldCheck,
  Save,
  LoaderCircle,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

import { useAuth } from "../../auth/AuthContext";
import { apiRequest } from "../../lib/api";
import "./SettingsPage.css";

interface ProfileResponse {
  admin: {
    id: string;
    name: string;
    email: string;
  };
}

interface MessageResponse {
  message?: string;
}

export default function SettingsPage() {
  const { admin, updateAdmin } = useAuth();

  const [name, setName] = useState(admin?.name ?? "");
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");

  useEffect(() => {
    setName(admin?.name ?? "");
  }, [admin?.name]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileMessage("");
    setProfileError("");

    const trimmedName = name.trim();

    if (trimmedName.length < 2 || trimmedName.length > 80) {
      setProfileError("Name must be between 2 and 80 characters.");
      return;
    }

    setProfileLoading(true);

    try {
      const response = await apiRequest<ProfileResponse>(
        "/api/v1/auth/me",
        {
          method: "PATCH",
          body: JSON.stringify({ name: trimmedName }),
        },
      );

      updateAdmin(response.data.admin);
      setName(response.data.admin.name);
      setProfileMessage("Your profile has been updated.");
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : "Unable to update your profile.",
      );
    } finally {
      setProfileLoading(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordMessage("");
    setPasswordError("");

    if (newPassword.length < 12 || newPassword.length > 128) {
      setPasswordError("New password must be between 12 and 128 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }

    if (currentPassword === newPassword) {
      setPasswordError("Choose a password different from your current one.");
      return;
    }

    setPasswordLoading(true);

    try {
      const response = await apiRequest<MessageResponse>(
        "/api/v1/auth/password",
        {
          method: "PATCH",
          body: JSON.stringify({
            currentPassword,
            newPassword,
          }),
        },
      );

      setPasswordMessage(response.message ?? "Password changed successfully.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setPasswordError(
        err instanceof Error ? err.message : "Unable to change your password.",
      );
    } finally {
      setPasswordLoading(false);
    }
  }

  return (
    <div className="settings-page">
      <section className="settings-card panel">
        <div className="settings-card-heading">
          <div className="settings-heading-icon">
            <UserRound size={20} />
          </div>
          <div>
            <h3>Admin Profile</h3>
            <p>Manage the information shown in your admin session.</p>
          </div>
        </div>

        <form onSubmit={saveProfile} className="settings-form">
          <div className="settings-field">
            <label htmlFor="settings-name">Display name</label>
            <input
              id="settings-name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              minLength={2}
              maxLength={80}
              required
              autoComplete="name"
            />
          </div>

          <div className="settings-field">
            <label htmlFor="settings-email">Email address</label>
            <input
              id="settings-email"
              type="email"
              value={admin?.email ?? ""}
              readOnly
              disabled
            />
            <small>Email address is read-only in this version.</small>
          </div>

          {profileError && (
            <div className="settings-feedback is-error">
              <AlertCircle size={16} />
              {profileError}
            </div>
          )}

          {profileMessage && (
            <div className="settings-feedback is-success">
              <CheckCircle2 size={16} />
              {profileMessage}
            </div>
          )}

          <div className="settings-form-actions">
            <button type="submit" disabled={profileLoading}>
              {profileLoading ? (
                <LoaderCircle size={16} className="settings-spinning" />
              ) : (
                <Save size={16} />
              )}
              Save profile
            </button>
          </div>
        </form>
      </section>

      <section className="settings-card panel">
        <div className="settings-card-heading">
          <div className="settings-heading-icon">
            <LockKeyhole size={20} />
          </div>
          <div>
            <h3>Change Password</h3>
            <p>Update the password used to access the admin console.</p>
          </div>
        </div>

        <form onSubmit={changePassword} className="settings-form">
          <div className="settings-field">
            <label htmlFor="settings-current-password">
              Current password
            </label>
            <input
              id="settings-current-password"
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              maxLength={128}
              required
              autoComplete="current-password"
            />
          </div>

          <div className="settings-field">
            <label htmlFor="settings-new-password">New password</label>
            <input
              id="settings-new-password"
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              minLength={12}
              maxLength={128}
              required
              autoComplete="new-password"
            />
            <small>Use between 12 and 128 characters.</small>
          </div>

          <div className="settings-field">
            <label htmlFor="settings-confirm-password">
              Confirm new password
            </label>
            <input
              id="settings-confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              minLength={12}
              maxLength={128}
              required
              autoComplete="new-password"
            />
          </div>

          {passwordError && (
            <div className="settings-feedback is-error">
              <AlertCircle size={16} />
              {passwordError}
            </div>
          )}

          {passwordMessage && (
            <div className="settings-feedback is-success">
              <CheckCircle2 size={16} />
              {passwordMessage}
            </div>
          )}

          <div className="settings-form-actions">
            <button type="submit" disabled={passwordLoading}>
              {passwordLoading ? (
                <LoaderCircle size={16} className="settings-spinning" />
              ) : (
                <ShieldCheck size={16} />
              )}
              Update password
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
