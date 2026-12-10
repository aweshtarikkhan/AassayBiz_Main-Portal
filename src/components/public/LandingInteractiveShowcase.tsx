import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  TrendingUp,
  Clock,
  SlidersHorizontal,
  FileText,
  Users,
  Check,
  X,
  Gauge,
  IndianRupee,
  Calculator,
  Megaphone,
  Target,
  MapPin,
  ClipboardCheck,
  Wallet,
  Receipt,
  Package,
  BookOpen,
  UserCheck,
  CalendarClock,
  Headphones,
  Image as ImageIcon,
  Send,
  Sparkles,
  Tag,
  Share2,
  LayoutGrid,
  BarChart3,
  Video,
} from "lucide-react";

interface FeatureToggle {
  id: string;
  title: string;
  subtitle: string;
  impactScore: number;
  hoursSaved: number;
  icon: React.ElementType;
}

interface ModulePreset {
  id: string;
  name: string;
  icon: React.ElementType;
  metricLabel: string;
  maxSpeedup: number;
  features: FeatureToggle[];
}

const MODULE_PRESETS: ModulePreset[] = [
  {
    id: "accounting",
    name: "Accounting",
    icon: Calculator,
    metricLabel: "Billing & Filing Speed",
    maxSpeedup: 2.8,
    features: [
      {
        id: "acc_invoicing",
        title: "GST Invoicing, Estimates & WhatsApp Sharing",
        subtitle: "Create GST/POS invoices, estimates, delivery challans & send PDFs on WhatsApp with payment links",
        impactScore: 20,
        hoursSaved: 14,
        icon: FileText,
      },
      {
        id: "acc_gst_returns",
        title: "Auto GST Returns (GSTR-1/2B/3B) & Tally Sync",
        subtitle: "One-click JSON/Excel filing export, GSTR-2B matching & Tally ledger import",
        impactScore: 22,
        hoursSaved: 16,
        icon: IndianRupee,
      },
      {
        id: "acc_purchases_expenses",
        title: "Purchase Bills, Expenses & Vendor Ledgers",
        subtitle: "Record supplier bills, POs, debit/credit notes & track ITC automatically",
        impactScore: 18,
        hoursSaved: 11,
        icon: Receipt,
      },
      {
        id: "acc_inventory_ledgers",
        title: "Inventory, Barcode & Party Khata Reminders",
        subtitle: "Live stock alerts, batch/expiry tracking & automated overdue WhatsApp reminders",
        impactScore: 20,
        hoursSaved: 12,
        icon: Package,
      },
      {
        id: "acc_reports_books",
        title: "Double-Entry Books, P&L & Balance Sheet",
        subtitle: "Auto-posted journals, trial balance, cashflow & CA-ready audit reports",
        impactScore: 20,
        hoursSaved: 13,
        icon: BookOpen,
      },
    ],
  },
  {
    id: "hr_payroll",
    name: "HR & Payroll",
    icon: Users,
    metricLabel: "HR & Payroll Speed",
    maxSpeedup: 3.2,
    features: [
      {
        id: "hr_attendance",
        title: "Geo-Based Attendance, Shifts & Leave Tracking",
        subtitle: "GPS-fenced punch-in/out, shift rosters, holiday calendar & instant leave approvals",
        impactScore: 20,
        hoursSaved: 14,
        icon: MapPin,
      },
      {
        id: "hr_employees",
        title: "Employee Management & Digital Onboarding",
        subtitle: "Staff directory, KYC documents, salary structure setup & digital payslip signatures",
        impactScore: 18,
        hoursSaved: 11,
        icon: UserCheck,
      },
      {
        id: "hr_tasks",
        title: "Task Management & Team Tracking",
        subtitle: "Assign daily/project tasks, set deadlines & monitor real-time completion status",
        impactScore: 18,
        hoursSaved: 12,
        icon: ClipboardCheck,
      },
      {
        id: "hr_expenses",
        title: "Expense Management, Travel & Budgets",
        subtitle: "Fuel, public transport & outstation claims, employee budgets, advances & 1-click approval",
        impactScore: 20,
        hoursSaved: 19,
        icon: Wallet,
      },
      {
        id: "hr_payroll",
        title: "Automated Payroll, Overtime & Excel Export",
        subtitle: "Prorated salary, auto >9h overtime, PF/ESIC/PT/TDS, PDF payslips & attendance Excel",
        impactScore: 24,
        hoursSaved: 24,
        icon: Calculator,
      },
    ],
  },
  {
    id: "crm",
    name: "CRM & Sales",
    icon: Target,
    metricLabel: "Lead Conversion",
    maxSpeedup: 2.6,
    features: [
      {
        id: "crm_leads_fb",
        title: "Omnichannel Lead Capture & Facebook Sync",
        subtitle: "Auto-sync Facebook Lead Ads, website enquiries & manual leads into one unified inbox",
        impactScore: 22,
        hoursSaved: 12,
        icon: Share2,
      },
      {
        id: "crm_pipeline",
        title: "Visual Sales Pipeline & Deal Stages",
        subtitle: "Track deal progress, revenue forecasts, priority tags & 1-click lead-to-client conversion",
        impactScore: 20,
        hoursSaved: 10,
        icon: TrendingUp,
      },
      {
        id: "crm_followups",
        title: "Automated Follow-Ups, Calendar & Reminders",
        subtitle: "Scheduled call/meeting alerts, WhatsApp/email templates & zero missed follow-ups",
        impactScore: 20,
        hoursSaved: 11,
        icon: CalendarClock,
      },
      {
        id: "crm_quotes",
        title: "Quick Quotations, Proposals & Automations",
        subtitle: "Send branded quotes from leads, trigger auto-workflows & convert deals to invoices",
        impactScore: 19,
        hoursSaved: 9,
        icon: FileText,
      },
      {
        id: "crm_tickets_team",
        title: "Support Tickets & CRM Team Analytics",
        subtitle: "Resolve customer support tickets, assign team members & track conversion performance",
        impactScore: 19,
        hoursSaved: 10,
        icon: Headphones,
      },
    ],
  },
  {
    id: "promotion",
    name: "Promotions",
    icon: Megaphone,
    metricLabel: "Campaign Reach",
    maxSpeedup: 3.0,
    features: [
      {
        id: "promo_posters",
        title: "AI Marketing Posters & Offer Creatives",
        subtitle: "Generate branded sale, product & discount posters with your logo and contact details",
        impactScore: 22,
        hoursSaved: 12,
        icon: Sparkles,
      },
      {
        id: "promo_pamphlets",
        title: "Digital Pamphlets, Flyers & Catalogues",
        subtitle: "Design printable & shareable multi-product flyers, rate cards & seasonal pamphlets",
        impactScore: 20,
        hoursSaved: 10,
        icon: ImageIcon,
      },
      {
        id: "promo_whatsapp",
        title: "WhatsApp Bulk Broadcast & Campaigns",
        subtitle: "Send festive greetings, new arrivals & offer campaigns to customer segments in 1 click",
        impactScore: 22,
        hoursSaved: 14,
        icon: Send,
      },
      {
        id: "promo_social",
        title: "Social Launch & Festival Post Studio",
        subtitle: "Ready-to-post Indian festival, product launch & business update creatives for social media",
        impactScore: 18,
        hoursSaved: 9,
        icon: Megaphone,
      },
      {
        id: "promo_coupons_analytics",
        title: "Promo Coupons, Offers & Engagement Tracking",
        subtitle: "Create discount codes, track campaign reach & re-engage inactive buyers automatically",
        impactScore: 18,
        hoursSaved: 9,
        icon: Tag,
      },
    ],
  },
];

const INITIAL_ENABLED_FEATURES: Record<string, boolean> = MODULE_PRESETS.reduce(
  (acc, mod) => {
    mod.features.forEach((f) => {
      acc[f.id] = true;
    });
    return acc;
  },
  {} as Record<string, boolean>
);

export function LandingInteractiveShowcase() {
  const [selectedModuleId, setSelectedModuleId] = useState<string>("accounting");
  const [enabledFeatures, setEnabledFeatures] = useState<Record<string, boolean>>(
    INITIAL_ENABLED_FEATURES
  );

  const currentModule =
    MODULE_PRESETS.find((m) => m.id === selectedModuleId) || MODULE_PRESETS[0];

  const toggleFeature = (id: string) => {
    setEnabledFeatures((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  // Compute live interactive efficiency and time savings for the active module
  const activeCount = currentModule.features.filter((f) => enabledFeatures[f.id]).length;
  const efficiencyScore = currentModule.features.reduce((acc, feat) => {
    return acc + (enabledFeatures[feat.id] ? feat.impactScore : 0);
  }, 0);
  const totalHoursSaved = currentModule.features.reduce((acc, feat) => {
    return acc + (enabledFeatures[feat.id] ? feat.hoursSaved : 0);
  }, 0);
  const speedupValue = (
    1 +
    ((currentModule.maxSpeedup - 1) * efficiencyScore) / 100
  ).toFixed(1);

  return (
    <section className="py-8 sm:py-10 bg-gradient-to-b from-[#120a33] via-[#1a0f44] to-[#120a33] text-white relative overflow-hidden border-t border-b border-white/10 shadow-2xl">
      {/* Dynamic ambient lighting accents */}
      <div className="absolute top-0 left-1/4 -translate-y-1/2 w-[500px] h-[500px] bg-[#e77817]/15 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 translate-y-1/2 w-[450px] h-[450px] bg-[#6366f1]/20 rounded-full blur-[120px] pointer-events-none" />

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Section Header */}
        <div className="text-center max-w-5xl mx-auto mb-5 sm:mb-6">
          <h2 className="text-xl sm:text-3xl lg:text-[34px] font-black tracking-tight text-white leading-tight mb-2 md:whitespace-nowrap">
            See how much time &amp; money{" "}
            <span className="bg-gradient-to-r from-[#ffaa47] via-[#ff8522] to-[#e77817] bg-clip-text text-transparent">
              Aassay Biz
            </span>{" "}
            saves
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 max-w-5xl mx-auto font-normal leading-relaxed md:whitespace-nowrap">
            Explore our 4 core modules and toggle features on or off to see exact monthly hours saved and efficiency gains.
          </p>
        </div>

        {/* 1. 4-Module Selector */}
        <div className="max-w-3xl mx-auto mb-5 p-1 rounded-xl sm:rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md grid grid-cols-2 sm:grid-cols-4 gap-1 shadow-inner">
          {MODULE_PRESETS.map((mod) => {
            const Icon = mod.icon;
            const isSelected = mod.id === selectedModuleId;
            return (
              <button
                key={mod.id}
                onClick={() => setSelectedModuleId(mod.id)}
                className={`flex items-center justify-center gap-2 py-2 px-2.5 sm:px-3 rounded-lg sm:rounded-xl text-[11px] sm:text-sm font-bold transition-all duration-200 cursor-pointer whitespace-nowrap ${
                  isSelected
                    ? "bg-gradient-to-r from-[#e77817] to-[#ff9438] text-white shadow-md shadow-orange-500/30 scale-[1.01]"
                    : "text-slate-300 hover:text-white hover:bg-white/5"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{mod.name}</span>
              </button>
            );
          })}
        </div>

        {/* 2. Unified Interactive Experience Card */}
        <div className="rounded-2xl sm:rounded-3xl bg-[#180d40]/85 border border-indigo-400/20 backdrop-blur-xl shadow-2xl p-4 sm:p-5 lg:p-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-center">
            {/* Left Column: Interactive Feature Switches (7 cols) */}
            <div className="lg:col-span-7 flex flex-col gap-2.5">
              <div className="flex items-center justify-between pb-2 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <LayoutGrid className="w-4 h-4 text-amber-400" />
                  <span className="text-[11px] sm:text-xs font-bold text-white uppercase tracking-wider">
                    {currentModule.name} Features:
                  </span>
                </div>
                <span className="text-[11px] text-slate-300 font-medium">
                  {activeCount} of {currentModule.features.length} Active
                </span>
              </div>

              {/* Toggles List */}
              <div className="space-y-2.5">
                {currentModule.features.map((feat) => {
                  const isEnabled = !!enabledFeatures[feat.id];
                  const Icon = feat.icon;
                  return (
                    <div
                      key={feat.id}
                      onClick={() => toggleFeature(feat.id)}
                      className={`p-2.5 sm:p-3 rounded-xl border transition-all duration-200 cursor-pointer flex items-center justify-between gap-3 group ${
                        isEnabled
                          ? "bg-[#221556]/80 border-indigo-400/25 hover:border-amber-400/45 shadow-sm"
                          : "bg-white/5 border-white/10 hover:border-white/20 opacity-60"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                            isEnabled
                              ? "bg-gradient-to-br from-[#e77817] to-[#ff9438] text-white shadow-sm"
                              : "bg-white/10 text-slate-400"
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-white group-hover:text-amber-200 transition-colors">
                            {feat.title}
                          </div>
                          <div className="text-[11px] text-slate-300 mt-0.5 line-clamp-2">
                            {feat.subtitle}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <span
                          className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold font-mono border ${
                            isEnabled
                              ? "bg-amber-400/15 text-amber-300 border-amber-400/30"
                              : "bg-white/5 text-slate-400 border-white/10 line-through"
                          }`}
                        >
                          <Clock className="w-2.5 h-2.5" />
                          ~{feat.hoursSaved}h/mo
                        </span>

                        {/* Interactive iOS-style Toggle Pill */}
                        <div
                          className={`w-10 h-5.5 rounded-full transition-colors flex items-center p-0.5 shrink-0 ${
                            isEnabled ? "bg-[#e77817] justify-end" : "bg-white/20 justify-start"
                          }`}
                        >
                          <div className="w-4.5 h-4.5 rounded-full bg-white shadow-sm flex items-center justify-center">
                            {isEnabled ? (
                              <Check className="w-2.5 h-2.5 text-[#e77817] stroke-[3]" />
                            ) : (
                              <X className="w-2.5 h-2.5 text-slate-400 stroke-[3]" />
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right Column: Live Calculated Business Benefit Card (5 cols) */}
            <div className="lg:col-span-5 flex flex-col gap-3.5">
              <div className="rounded-2xl bg-gradient-to-br from-[#1b0f47] via-[#271565] to-[#2e1657] border border-indigo-400/25 p-5 shadow-2xl relative overflow-hidden">
                {/* Background soft glow */}
                <div className="absolute -top-12 -right-12 w-36 h-36 bg-[#ff8522]/25 rounded-full blur-2xl pointer-events-none" />

                {/* Benefit Header */}
                <div className="flex items-center gap-2.5 pb-3.5 mb-3.5 border-b border-white/10 relative z-10">
                  <BarChart3 className="w-5 h-5 text-amber-400 shrink-0" />
                  <span className="text-sm font-extrabold text-white uppercase tracking-wider">
                    Benefit
                  </span>
                </div>

                {/* Main Dynamic Metric Callouts (Unified Divided Box) */}
                <div className="rounded-xl bg-[#190d42]/80 border border-indigo-400/20 p-4 grid grid-cols-2 divide-x divide-white/15 relative z-10">
                  {/* Metric 1: Monthly Hours Saved */}
                  <div className="pr-3 text-center flex flex-col items-center justify-center">
                    <Clock className="w-5 h-5 text-amber-400 mb-1.5" />
                    <span className="text-[11px] sm:text-xs text-slate-300 font-medium">
                      Time Saved
                    </span>
                    <div className="text-2xl sm:text-[26px] font-black text-amber-400 font-mono mt-0.5 leading-tight">
                      ~{totalHoursSaved}h/mo
                    </div>
                  </div>

                  {/* Metric 2: Module Speedup */}
                  <div className="pl-3 text-center flex flex-col items-center justify-center">
                    <TrendingUp className="w-5 h-5 text-emerald-400 mb-1.5" />
                    <span className="text-[11px] sm:text-xs text-slate-300 font-medium">
                      {currentModule.metricLabel}
                    </span>
                    <div className="text-2xl sm:text-[26px] font-black text-emerald-400 font-mono mt-0.5 leading-tight">
                      {speedupValue}x Faster
                    </div>
                  </div>
                </div>
              </div>

              {/* Stacked Full-Width CTA Buttons (Outside Benefit Box) */}
              <div className="flex flex-col gap-3 w-full">
                <Link
                  to="/book-demo"
                  className="w-full h-12 px-4 bg-gradient-to-r from-[#e77817] to-[#ff9438] hover:from-[#d46a0f] hover:to-[#ea7617] text-white font-extrabold text-sm rounded-xl shadow-lg shadow-orange-500/25 flex items-center justify-between transition-all hover:scale-[1.01] active:scale-[0.99]"
                >
                  <span className="w-4 shrink-0" />
                  <span className="flex items-center gap-2">
                    <Video className="w-4 h-4 shrink-0" />
                    <span>Book Free Live Demo</span>
                  </span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>

                <Link
                  to="/pricing"
                  className="w-full h-12 px-4 bg-gradient-to-r from-[#4f46e5] to-[#6366f1] hover:from-[#4338ca] hover:to-[#4f46e5] text-white font-bold text-sm rounded-xl shadow-lg shadow-indigo-500/25 flex items-center justify-between transition-all hover:scale-[1.01] active:scale-[0.99]"
                >
                  <span className="w-4 shrink-0" />
                  <span className="flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 shrink-0" />
                    <span>Explore Plans &amp; Pricing</span>
                  </span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

