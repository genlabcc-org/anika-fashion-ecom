import { useState, useEffect } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { authService } from "../services/authService";
import AuthOtpInput from "./AuthOtpInput";
import "./JewelrySignup.css";
import Toast from "../components/Toast";
import signupImg from "../assets/sign/welcome.png";
import anikalogo from "../assets/offers/logo.svg";
import SEO from "../components/SEO";

export default function JewelrySignup() {
  const location = useLocation();
  const checkout = location.state?.checkout;
  const [mode, setMode] = useState(location.state?.mode || "whatsapp");
  const [phone, setPhone] = useState(location.state?.phone || "");
  const [email, setEmail] = useState(location.state?.email || "");
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState({ message: "", type: "" });
  const navigate = useNavigate();

  const showToast = (message, type = "info") => {
    setToast({ message: "", type: "" });
    setTimeout(() => setToast({ message, type }), 10);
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
        const result = await authService.startWhatsAppOtp(phone, { allowCreate: true });
        showToast(
          result.flow === "link_email" && result.maskedEmail
            ? `Existing account (${result.maskedEmail}) found! OTP sent on WhatsApp.`
            : "OTP sent on WhatsApp!",
          "success"
        );
        setTimeout(
          () =>
            navigate("/account/otp-verify", {
              state: {
                checkout,
                channel: "whatsapp",
                flow: result.flow,
                phone: result.phone,
                maskedEmail: result.maskedEmail || "",
              },
            }),
          1200
        );
      } catch (error) {
        showToast(error?.message || "Failed to send WhatsApp OTP.", "error");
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
      const existingUser = await authService.checkUserExists(cleanEmail);

      if (existingUser) {
        // Existing user → send OTP directly
        await authService.signInWithOtp(cleanEmail);
        showToast("OTP sent! Check your email.", "success");
        setTimeout(
          () =>
            navigate("/account/otp-verify", {
              state: { checkout, channel: "email", email: cleanEmail },
            }),
          1200
        );
      } else {
        // New user → send OTP with create
        await authService.signInWithOtp(cleanEmail, { shouldCreateUser: true });
        showToast("OTP sent to email!", "success");
        setTimeout(
          () =>
            navigate("/account/otp-verify", {
              state: { checkout, channel: "email", email: cleanEmail },
            }),
          1200
        );
      }
    } catch (error) {
      showToast(error.message, "error");
      setLoading(false);
    }
  };

  return (
    <div className="jewelry-page">
      <SEO title="Create Account" noindex={true} />
      <div className="jewelry-left">
        <img src={signupImg} alt="sign up Image" />
      </div>

      <div className="jewelry-right">
        <Link to="/">
          <div className="jewelry-logo">
            <img src={anikalogo} alt="Anika Logo" />
          </div>
        </Link>
        <div className="jewelry-form-wrapper">
          <h2 className="jewelry-title">{checkout ? "Verify to continue" : "Get Started Now"}</h2>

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

          <p className="jewelry-signup-text">
            {checkout
              ? "Verify your number or email to sign in or create an account and return to checkout."
              : <>Already have an account? <a href="/account/login">Sign In</a></>}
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