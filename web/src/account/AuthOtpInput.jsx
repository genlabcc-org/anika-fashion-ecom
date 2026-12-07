import "./AuthOtpInput.css";

/**
 * Shared WhatsApp / Email OTP channel selector and identifier input
 * used by both JewelryLogin and JewelrySignup.
 */
export default function AuthOtpInput({
  mode,
  onModeChange,
  phone,
  onPhoneChange,
  email,
  onEmailChange,
  onSubmit,
  disabled = false,
}) {
  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !disabled) {
      onSubmit?.();
    }
  };

  return (
    <>
      <div className="auth-mode-tabs" role="tablist" aria-label="Login method">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "whatsapp"}
          className={`auth-mode-tab${mode === "whatsapp" ? " auth-mode-tab--active" : ""}`}
          onClick={() => onModeChange("whatsapp")}
          disabled={disabled}
        >
          WhatsApp
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "email"}
          className={`auth-mode-tab${mode === "email" ? " auth-mode-tab--active" : ""}`}
          onClick={() => onModeChange("email")}
          disabled={disabled}
        >
          Email
        </button>
      </div>

      {mode === "whatsapp" ? (
        <>
          <label className="jewelry-label" htmlFor="whatsapp-phone">
            Enter WhatsApp Number
          </label>
          <div className="auth-phone-group">
            <span className="auth-phone-prefix">+91</span>
            <input
              id="whatsapp-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              className="jewelry-input auth-phone-input"
              value={phone}
              onChange={(e) => onPhoneChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="10-digit WhatsApp number"
              maxLength={16}
              disabled={disabled}
            />
          </div>
        </>
      ) : (
        <>
          <label className="jewelry-label" htmlFor="email">
            Enter Email
          </label>
          <input
            id="email"
            type="email"
            className="jewelry-input"
            value={email}
            onChange={(e) => onEmailChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder=""
            maxLength={64}
            disabled={disabled}
          />
        </>
      )}
    </>
  );
}
