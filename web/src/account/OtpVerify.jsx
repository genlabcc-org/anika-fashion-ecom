import { useState, useRef, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { authService } from "../services/authService";
import "./OtpVerify.css";
import otpImg from "../assets/sign/welcome.png";
import Toast from "../components/Toast";
import SEO from "../components/SEO";

export default function OtpVerify() {
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(30);
  const [toast, setToast] = useState({ message: "", type: "" });
  const inputRefs = useRef([]);

  const location = useLocation();
  const email = location.state?.email;
  const phone = location.state?.phone;
  const flow = location.state?.flow || "sms";
  const maskedEmail = location.state?.maskedEmail || "";
  const channel = location.state?.channel || (phone ? "whatsapp" : "email");
  const isWhatsApp = channel === "whatsapp";
  const isLinkEmailFlow = isWhatsApp && flow === "link_email";
  const hasTarget = isWhatsApp ? Boolean(phone) : Boolean(email);
  const navigate = useNavigate();

  const showToast = (message, type = "info") => {
    setToast({ message: "", type: "" });
    setTimeout(() => setToast({ message, type }), 10);
  };

  useEffect(() => {
    if (!hasTarget) {
      navigate("/account/login", { replace: true });
    }
  }, [hasTarget, navigate]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleChange = (index, value) => {
    const digit = value.replace(/\D/g, "").slice(-1);
    const newOtp = [...otp];
    newOtp[index] = digit;
    setOtp(newOtp);
    if (digit && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index, e) => {
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "Enter" && !loading) {
      handleVerify();
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    const newOtp = [...otp];
    pasted.split("").forEach((char, i) => { newOtp[i] = char; });
    setOtp(newOtp);
    const lastIndex = Math.min(pasted.length, 5);
    inputRefs.current[lastIndex]?.focus();
  };

  const handleVerify = async () => {
    if (loading || !hasTarget) return;
    const code = otp.join("");
    if (code.length < 6) {
      showToast("Please enter all 6 digits.", "error");
      return;
    }

    setLoading(true);

    try {
      if (isLinkEmailFlow) {
        await authService.verifyWhatsAppLinkOtp(phone, code);
      } else if (isWhatsApp) {
        await authService.verifyPhoneOtp(phone, code);
      } else {
        await authService.verifyOtp(email, code, "email");
      }
      showToast(
        isLinkEmailFlow ? "WhatsApp linked & login successful!" : "Login successful!",
        "success"
      );
      const checkout = location.state?.checkout;
      if (checkout) {
        navigate("/shipping", { state: checkout, replace: true });
      } else {
        setTimeout(() => navigate("/profile"), 1200);
      }
    } catch (error) {
      showToast(error?.message || "Invalid or expired OTP.", "error");
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resending || loading || resendCooldown > 0 || !hasTarget) return;
    setResending(true);
    setOtp(["", "", "", "", "", ""]);
    inputRefs.current[0]?.focus();

    try {
      if (isLinkEmailFlow) {
        await authService.resendWhatsAppLinkOtp(phone);
        showToast("OTP resent on WhatsApp!", "success");
      } else if (isWhatsApp) {
        await authService.signInWithPhoneOtp(phone);
        showToast("OTP resent on WhatsApp!", "success");
      } else {
        await authService.signInWithOtp(email);
        showToast("OTP resent!", "success");
      }
      setResendCooldown(30);
    } catch (error) {
      showToast(error?.message || "Failed to resend OTP.", "error");
    } finally {
      setResending(false);
    }
  };

  const targetDisplay = isWhatsApp
    ? `WhatsApp ${authService.formatWhatsAppPhoneDisplay(phone)}`
    : (email ?? "your email");

  return (
    <div className="otp-page">
      <SEO title="Verify OTP" noindex={true} />

      <div className="otp-left">
        <img src={otpImg} alt="OTP Image" />
      </div>

      <div className="otp-right">
        <div className="otp-form-wrapper">

          <h1 className="otp-title">Enter OTP</h1>
          <p className="otp-subtitle">
            6-digit code sent to {targetDisplay}
          </p>
          {isLinkEmailFlow && maskedEmail && (
            <p style={{ fontSize: "12.5px", color: "#4b5563", marginTop: "-22px", marginBottom: "24px" }}>
              Account matched ({maskedEmail}) — verify to link WhatsApp &amp; sign in.
            </p>
          )}

          <div className="otp-boxes">
            {otp.map((digit, index) => (
              <input
                key={index}
                ref={(el) => (inputRefs.current[index] = el)}
                type="text"
                inputMode="numeric"
                maxLength={1}
                className="otp-box"
                value={digit}
                onChange={(e) => handleChange(index, e.target.value)}
                onKeyDown={(e) => handleKeyDown(index, e)}
                onPaste={handlePaste}
                disabled={loading}
              />
            ))}
          </div>

          <button
            className="otp-btn-verify"
            onClick={handleVerify}
            disabled={loading}
          >
            {loading ? (
              <span className="otp-btn-loading">
                <span className="otp-spinner" />
                Verifying...
              </span>
            ) : (
              "Verify"
            )}
          </button>

          <p className="otp-resend-text">
            {resendCooldown > 0 ? (
              <>Resend OTP in {resendCooldown}s</>
            ) : (
              <>
                Resend OTP Now!{" "}
                <button
                  className="otp-resend-link"
                  onClick={handleResend}
                  disabled={loading || resending}
                >
                  {resending ? "Resending..." : "Click Here"}
                </button>
              </>
            )}
          </p>

        </div>
      </div>
      <Toast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: "", type: "" })}
      />
    </div>
  );
}