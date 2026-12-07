import { Link } from "react-router-dom";

import {
  Tractor,
  Globe2,
  Brain,
  Wallet,
  ShieldCheck,
  ArrowRight,
  ChartNoAxesCombined,
} from "lucide-react";
import { Logo } from "../components/Logo";

import { speciesOptions } from "../config/livestock";

// Main features and problems addressed by Zizifarm.
const features = [
  {
    icon: Tractor,
    title: "Livestock management",
    description: "Manage individual animals, herds, flocks and batches.",
  },
  {
    icon: Globe2,
    title: "Remote farm supervision",
    description: "Assign tasks and review worker evidence from anywhere.",
  },
  {
    icon: Brain,
    title: "Intelligent farming",
    description: "Analyse farm records using Anthropic Claude AI.",
  },
  {
    icon: Wallet,
    title: "Integrated payments",
    description: "Manage M-Pesa and Stripe payment workflows.",
  },
  {
    icon: ChartNoAxesCombined,
    title: "Farm analytics",
    description: "Monitor livestock production and recorded finances.",
  },
  {
    icon: ShieldCheck,
    title: "Security and accountability",
    description: "Manage farm permissions and protect private records.",
  },
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-canvas">

      {/* Public navigation */}
      <header className="border-b bg-white">
        <nav className="mx-auto flex max-w-7xl items-center
          justify-between gap-3 px-5 py-4">

          <Link to="/" className="flex items-center gap-2
            text-2xl font-bold text-forest">
            <Logo size={44} /> zizifarm.
          </Link>

          <div className="flex gap-2">
            <Link to="/login" className="btn-secondary">Log in</Link>
            <Link to="/register" className="btn">Get started</Link>
          </div>
        </nav>
      </header>

      {/* Hero section and supported farming enterprises */}
      <section className="bg-forest text-white">
        <div className="mx-auto grid max-w-7xl items-center
          gap-10 px-6 py-20 lg:grid-cols-2">

          <div className="space-y-6">
            <p className="text-sm font-semibold uppercase
              tracking-widest text-green-200">
              The future of African farming
            </p>

            <h1 className="text-4xl font-bold leading-tight md:text-6xl">
              Your farm.<br />
              Always within reach.
            </h1>

            <p className="max-w-xl text-lg text-green-100">
              Manage livestock, supervise your workforce,
              track production and make informed decisions
              through one intelligent farming platform.
            </p>

            <Link to="/register" className="btn">
              Create your farm <ArrowRight size={18} />
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {speciesOptions.map((species) => (
              <article
                key={species.value}
                className="rounded-2xl border border-white/20
                  bg-white/10 p-6"
              >
                <span className="text-5xl">{species.icon}</span>
                <h2 className="mt-3 font-semibold">{species.label}</h2>
              </article>
            ))}

            <article className="rounded-2xl bg-harvest p-6 text-forest">
              <Brain size={42} />
              <h2 className="mt-3 font-bold">Intelligent farming</h2>
            </article>
          </div>
        </div>
      </section>

      {/* Application features */}
      <section className="mx-auto max-w-7xl px-6 py-16">
        <h2 className="page-title text-center">
          One platform. Multiple farming enterprises.
        </h2>

        <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {features.map(({ icon: Icon, title, description }) => (
            <article key={title} className="panel">
              <div className="inline-flex rounded-xl bg-sage p-3 text-growth">
                <Icon size={28} />
              </div>

              <h3 className="mt-4 font-bold text-forest">{title}</h3>

              <p className="mt-2 text-sm leading-6 text-slate-500">
                {description}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Registration call to action */}
      <section className="bg-sage px-6 py-14 text-center">
        <h2 className="page-title">Take control of your farm.</h2>

        <Link to="/register" className="btn mt-6">
          Register your farm <ArrowRight size={18} />
        </Link>
      </section>

      <footer className="bg-forest p-6 text-center text-sm text-green-100">
        Zizifarm — Empowering African farmers through technology.
      </footer>
    </div>
  );
}