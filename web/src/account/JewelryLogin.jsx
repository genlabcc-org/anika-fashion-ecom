import { useState, useEffect } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { authService } from "../services/authService";
import AuthOtpInput from "./AuthOtpInput";
import "./JewelryLogin.css"
import Toast from "../components/Toast";
import loginImg from "../assets/sign/welcome.png";
import anikalogo from "../assets/offers/logo.svg";
import SEO from "../components/SEO";

export default function JewelryLogin() {
  const location = useLocation();
  const [mode, setMode] = useState(location.state?.mode || "whatsapp");
  const [phone, setPhone] = useState(location.state?.phone || "");
  const [email, setEmail] = useState(location.state?.email || "");
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState({ message: "", type: "" });
  const navigate = useNavigate();

  const showToast = (message, type = "info") => {
    setToast({ message: "", type: ""});
    setTimeout(() => setToast({ message, type}), 10);
  };

  useEffect(() => {
    if (location.state?.message) {
      showToast(location.state.message, location.state.type || "info");
    }
  }, [location.state]);

  const handleSendOTP = async () => {
    if (loading) return;

    if (mode === "whatsapp") {
      const normalizedPhone = authService.normalizeWhatsAppPhone(phone);
      if (!normalizedPhone) {
        showToast("Please enter a valid 10-digit WhatsApp number.", "error");
        return;
      }

      setLoading(true);
      try {
        const result = await authService.startWhatsAppOtp(phone, { allowCreate: false });
        showToast(
          result.flow === "link_email" && result.maskedEmail
            ? `OTP sent on WhatsApp! Linking ${result.maskedEmail}`
            : "OTP sent on WhatsApp!",
          "success"
        );
        setTimeout(
          () =>
            navigate("/account/otp-verify", {
              state: {
                channel: "whatsapp",
                flow: result.flow,
                phone: result.phone,
                maskedEmail: result.maskedEmail || "",
              },
            }),
          1200
        );
      } catch (error) {
        const msg = String(error?.message || "");
        if (msg === "WHATSAPP_NOT_FOUND" || msg.toLowerCase().includes("signups not allowed")) {
          showToast("WhatsApp number not found! Please sign up first.", "error");
          setTimeout(
            () => navigate("/account/signup", { state: { mode: "whatsapp", phone } }),
            1500
          );
        } else {
          showToast(msg || "Failed to send WhatsApp OTP.", "error");
        }
        setLoading(false);
      }
      return;
    }

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      showToast("Please enter your email.", "error");
      return;
    }

    setLoading(true);

    try {
      // Step 1 — try to send OTP only if user exists
      await authService.signInWithOtp(cleanEmail, {
        shouldCreateUser: false,
      });

      // Step 3 — user exists → OTP sent → redirect to verify
      showToast("OTP sent to email!", "success");
      setTimeout(
        () =>
          navigate("/account/otp-verify", {
            state: { channel: "email", email: cleanEmail },
          }),
        1200
      );
    } catch (error) {
      // Step 2 — user doesn't exist → redirect to signup
      showToast("Email not found! Please sign up first.", "error");
      setTimeout(
        () => navigate("/account/signup", { state: { mode: "email", email: cleanEmail } }),
        1500
      );
      setLoading(false);
      return; // ← stops here
    }
  };

  return (
    <div className="jewelry-page">
      <SEO title="Account Login" noindex={true} />
      <div className="jewelry-left">
        <img
          src={loginImg}
          alt="login Image"
        />
      </div>

      {/* RIGHT — login form */}
      <div className="jewelry-right">
        <Link to="/">
          <div className="jewelry-logo">
            <img src= {anikalogo} alt = "Anika Logo"/>
          </div>
        </Link>
        <div className="jewelry-form-wrapper">

          <h2 className="jewelry-title">Login</h2>

          <AuthOtpInput
            mode={mode}
            onModeChange={setMode}
            phone={phone}
            onPhoneChange={setPhone}
            email={email}
            onEmailChange={setEmail}
            onSubmit={handleSendOTP}
            disabled={loading}
          />

          <button
            className="jewelry-btn-otp"
            onClick={handleSendOTP}
            disabled={loading}
          >
            {loading ? (
              <span className="jewelry-btn-loading">
                <span className="jewelry-spinner" />
                {mode === "whatsapp" ? "Sending WhatsApp OTP..." : "Sending OTP..."}
              </span>
            ) : (
              mode === "whatsapp" ? "Send WhatsApp OTP" : "Send OTP"
            )}
          </button>

          {/* Sign up link */}
          <p className="jewelry-signup-text">
            Don't have an account?{" "}
            <a href="/account/signup">Sign Up</a>
          </p>

        </div>
      </div>
      <Toast
        message={toast.message}
        type = {toast.type}
        onClose={() => setToast({ message: "", type: ""})}
      />
    </div>
  );
}
