import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Mail, Smartphone } from "lucide-react";
import { Logo } from "../components/Logo";

import { api } from "../api";
import { useApp } from "../context/AppContext";
import { Field, Feedback, Submit } from "../components/UI";

const initial = {
  name: "",
  email: "",
  password: "",
  phone: "",
  pin: "",
  code: "",
};

export default function Auth({ register = false }) {
  const { user, login } = useApp();
  const navigate = useNavigate();

  // Authentication method, controlled inputs and request state.
  const [method, setMethod] = useState("email");
  const [form, setForm] = useState(initial);
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  if (user) return <Navigate to="/farms" replace />;

  // Update form fields and invalidate OTP when the phone changes.
  function update(key, value) {
    setForm((previous) => ({
      ...previous,
      [key]: value,
      ...(key === "phone" ? { code: "" } : {}),
    }));

    if (key === "phone") setOtpSent(false);
  }

  function switchMethod(value) {
    setMethod(value);
    setForm(initial);
    setOtpSent(false);
    setError("");
    setMessage("");
  }

  // Request a verification code for phone registration.
  async function requestOtp() {
    setBusy(true);
    setError("");
    setMessage("");

    try {
      await api("/auth/otp/request", {
        method: "POST",
        body: { phone: form.phone },
      });

      setOtpSent(true);
      setMessage("Verification code requested.");
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  // Select the correct backend endpoint and authentication payload.
  async function submit(event) {
    event.preventDefault();

    setBusy(true);
    setError("");
    setMessage("");

    try {
      let endpoint;
      let payload;

      if (method === "email") {
        endpoint = register ? "/auth/register" : "/auth/login";

        payload = {
          email: form.email,
          password: form.password,
          ...(register ? { name: form.name } : {}),
        };
      } else {
        endpoint = register
          ? "/auth/phone/register"
          : "/auth/phone/login";

        payload = {
          phone: form.phone,
          pin: form.pin,
          ...(register
            ? { name: form.name, code: form.code }
            : {}),
        };
      }

      const result = await api(endpoint, {
        method: "POST",
        body: payload,
      });

      login(result);
      navigate("/farms", { replace: true });
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center
      bg-canvas px-4 py-12">

      <div className="panel w-full max-w-md space-y-6">
        <Link to="/" className="flex items-center justify-center
          gap-2 text-3xl font-bold text-forest">
          <Logo size={52} /> zizifarm.
        </Link>

        <div className="text-center">
          <h1 className="page-title">
            {register ? "Create your account" : "Welcome back"}
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Your farm. Always within reach.
          </p>
        </div>

        {/* Choose email or phone authentication. */}
        <div className="grid grid-cols-2 gap-2">
          <button
            className={method === "email" ? "btn" : "btn-secondary"}
            disabled={busy}
            onClick={() => switchMethod("email")}
          >
            <Mail size={18} /> Email
          </button>

          <button
            className={method === "phone" ? "btn" : "btn-secondary"}
            disabled={busy}
            onClick={() => switchMethod("phone")}
          >
            <Smartphone size={18} /> Phone
          </button>
        </div>

        <Feedback error={error} message={message} />

        <form onSubmit={submit} className="space-y-4">
          <fieldset disabled={busy} className="space-y-4">

            {register && (
              <Field label="Full name">
                <input
                  className="field"
                  value={form.name}
                  minLength={2}
                  maxLength={100}
                  autoComplete="name"
                  required
                  onChange={(e) => update("name", e.target.value)}
                />
              </Field>
            )}

            {/* Email authentication fields */}
            {method === "email" ? (
              <>
                <Field label="Email address">
                  <input
                    type="email"
                    className="field"
                    value={form.email}
                    autoComplete="email"
                    required
                    onChange={(e) => update("email", e.target.value)}
                  />
                </Field>

                <Field label="Password">
                  <input
                    type="password"
                    className="field"
                    value={form.password}
                    minLength={10}
                    maxLength={72}
                    autoComplete={register
                      ? "new-password"
                      : "current-password"}
                    required
                    onChange={(e) => update("password", e.target.value)}
                  />
                </Field>
              </>
            ) : (
              <>
                {/* Phone verification and PIN authentication */}
                <Field label="Kenyan mobile number">
                  <input
                    type="tel"
                    className="field"
                    placeholder="0712345678"
                    value={form.phone}
                    autoComplete="tel"
                    required
                    onChange={(e) => update("phone", e.target.value)}
                  />
                </Field>

                {register && (
                  <>
                    <button
                      type="button"
                      className="btn-secondary w-full"
                      disabled={!form.phone.trim()}
                      onClick={requestOtp}
                    >
                      {otpSent ? "Resend OTP" : "Send OTP"}
                    </button>

                    <Field label="Verification code">
                      <input
                        className="field"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        value={form.code}
                        required
                        onChange={(e) => update("code", e.target.value)}
                      />
                    </Field>
                  </>
                )}

                <Field label="Your 6–8 digit PIN">
                  <input
                    type="password"
                    className="field"
                    inputMode="numeric"
                    pattern="[0-9]{6,8}"
                    maxLength={8}
                    autoComplete={register
                      ? "new-password"
                      : "current-password"}
                    value={form.pin}
                    required
                    onChange={(e) => update("pin", e.target.value)}
                  />
                </Field>
              </>
            )}
          </fieldset>

          <div className="grid">
            <Submit
              busy={busy}
              disabled={register && method === "phone" && !otpSent}
            >
              {register ? "Create account" : "Sign in"}
            </Submit>
          </div>
        </form>

        <p className="text-center text-sm text-slate-500">
          {register ? "Already have an account? " : "New to Zizifarm? "}

          <Link
            to={register ? "/login" : "/register"}
            className="font-semibold text-growth"
          >
            {register ? "Log in" : "Register"}
          </Link>
        </p>
      </div>
    </main>
  );
}