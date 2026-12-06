import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  Mail,
  MapPin,
  Phone,
  QrCode,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { CollegeEvent, CollegeSettings, DEFAULT_POSTERS, PageRoute } from '../types';

interface LandingPageProps {
  events: CollegeEvent[];
  settings: CollegeSettings;
  loadingEvents: boolean;
  onNavigate: (page: PageRoute) => void;
  onSelectEventForRegister: (eventId: string) => void;
}

export function LandingPage({
  events,
  settings,
  loadingEvents,
  onNavigate,
  onSelectEventForRegister,
}: LandingPageProps) {
  const { profile, activeRole } = useAuth();
  const { showToast } = useToast();
  const [contactForm, setContactForm] = useState({ name: '', email: '', message: '' });
  const [contactSent, setContactSent] = useState(false);

  const upcomingEvents = events
    .filter((e) => e.status === 'upcoming' || e.status === 'ongoing')
    .slice(0, 6);

  const openDashboard = () => {
    if (!profile) {
      onNavigate('login');
      return;
    }
    if (activeRole === 'admin') onNavigate('admin-dashboard');
    else if (activeRole === 'faculty') onNavigate('faculty-dashboard');
    else onNavigate('student-dashboard');
  };

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactForm.name.trim() || !contactForm.email.includes('@') || !contactForm.message.trim()) {
      showToast('Please enter your name, valid email, and inquiry message.', 'error');
      return;
    }
    setContactSent(true);
    setContactForm({ name: '', email: '', message: '' });
    showToast('Inquiry submitted to the Campus Event Office.', 'success');
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 exact zones */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="flex items-center gap-2.5 text-lg font-display font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 text-white flex items-center justify-center">
              <GraduationCap className="w-4 h-4" />
            </span>
            AttendX
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#events" className="hover:text-blue-600 transition-colors whitespace-nowrap shrink-0">
              Events
            </a>
            <a href="#features" className="hover:text-blue-600 transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#workflow" className="hover:text-blue-600 transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#contact" className="hover:text-blue-600 transition-colors whitespace-nowrap shrink-0">
              Contact
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={openDashboard}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              {profile ? 'Open Dashboard' : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden bg-gradient-to-b from-slate-50 via-white to-white border-b border-slate-200/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
            <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-xs font-medium text-blue-700 mb-3">
                  {settings.collegeName} · Academic Session {settings.academicSession}
                </p>
                <h1 className="font-display font-extrabold text-slate-900 tracking-tight leading-[1.1] text-4xl sm:text-5xl max-w-2xl [text-wrap:balance]">
                  Smart College Event Attendance Management
                </h1>
                <p className="mt-5 text-lg text-slate-600 leading-relaxed max-w-xl">
                  Manage Events, Simplify Registrations, and Track Attendance Digitally.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => (profile ? openDashboard() : onNavigate('register'))}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-white text-sm font-semibold shadow-sm hover:from-blue-700 hover:to-violet-700 transition-all whitespace-nowrap shrink-0"
                  >
                    Get Started
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <a
                    href="#events"
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    Explore Events
                  </a>
                </div>
              </div>

              <div className="lg:col-span-6 flex items-center">
                <div className="w-full rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-sm">
                  <div className="aspect-video w-full bg-slate-100 overflow-hidden">
                    <img
                      src="/src/assets/images/ghristu_pune_banner.jpg"
                      alt="G H Raisoni International Skill Tech University, Pune campus building"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="px-5 py-4 border-t border-slate-100 bg-white">
                    <p className="text-xs font-semibold text-blue-700">
                      {settings.collegeName}
                    </p>
                    <p className="text-sm font-display font-semibold text-slate-900 mt-0.5">
                      Unified Campus Portal · QR, Unique Code &amp; Faculty Verification
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Full-width 4-column summary strip */}
            <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-8 border-t border-slate-200">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <p className="text-sm font-semibold text-slate-900">Three Check-In Methods</p>
                <p className="text-xs text-slate-600 mt-1">QR scan, unique event code, and faculty manual roster.</p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <p className="text-sm font-semibold text-slate-900">Role-Scoped Portals</p>
                <p className="text-xs text-slate-600 mt-1">Dedicated workspaces for Admin, Faculty, and Students.</p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <p className="text-sm font-semibold text-slate-900">Duplicate Prevention</p>
                <p className="text-xs text-slate-600 mt-1">Database-enforced single registration and attendance locks.</p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <p className="text-sm font-semibold text-slate-900">Audit-Ready Exports</p>
                <p className="text-xs text-slate-600 mt-1">Download PDF, Excel sheets, or print attendance rosters.</p>
              </div>
            </div>
          </div>
        </section>

        {/* Featured Upcoming Events */}
        <section id="events" className="py-16 lg:py-20 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
              <div>
                <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
                  Featured Upcoming Events
                </h2>
                <p className="mt-2 text-sm text-slate-600 max-w-2xl">
                  Browse active seminars, workshops, hackathons, cultural festivals, and sports meets scheduled across campus.
                </p>
              </div>
              <button
                type="button"
                onClick={() => (profile ? onNavigate('event-registration') : onNavigate('login'))}
                className="text-sm font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                View all events
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {loadingEvents ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-50 animate-pulse">
                    <div className="aspect-[4/3] bg-slate-200" />
                    <div className="p-5 space-y-3">
                      <div className="h-4 bg-slate-200 rounded w-1/2" />
                      <div className="h-5 bg-slate-200 rounded w-3/4" />
                      <div className="h-4 bg-slate-200 rounded w-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : upcomingEvents.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center">
                <Calendar className="w-10 h-10 text-blue-600 mx-auto mb-3" />
                <h3 className="text-lg font-display font-semibold text-slate-900">
                  No upcoming events published yet
                </h3>
                <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
                  Sign in as an Administrator or Faculty Coordinator to create your first college event or load the sample campus dataset.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="mt-5 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors"
                >
                  Sign In to Manage Events
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {upcomingEvents.map((event) => {
                  const poster = event.posterUrl || DEFAULT_POSTERS[event.category];
                  const seatsLeft = Math.max(0, event.maxCapacity - event.registeredCount);
                  return (
                    <article
                      key={event.id}
                      className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col hover:border-blue-300 transition-colors"
                    >
                      <div className="aspect-[4/3] bg-slate-100 relative overflow-hidden">
                        <img
                          src={poster}
                          alt={event.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="p-5 flex-1 flex flex-col">
                        <div className="text-xs text-slate-500 flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-violet-700">{event.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{event.date}</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{event.venue}</span>
                        </div>
                        <h3 className="mt-2 font-display text-lg font-bold text-slate-900 leading-snug">
                          {event.title}
                        </h3>
                        <p className="mt-2 text-sm text-slate-600 line-clamp-2 flex-1">
                          {event.description}
                        </p>
                        <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                          <span className="text-xs text-slate-600 tabular-nums">
                            {seatsLeft} of {event.maxCapacity} seats open
                          </span>
                          <button
                            type="button"
                            onClick={() => onSelectEventForRegister(event.id)}
                            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
                          >
                            Register Now
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Website Features (Asymmetric Bento Grid) */}
        <section id="features" className="py-16 lg:py-20 bg-slate-50 border-y border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-12">
              <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
                Built for Campus Operations
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Every workflow connects event scheduling, student directories, digital verification, and departmental reporting in one platform.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="md:col-span-2 rounded-2xl border border-slate-200 bg-white p-7 flex flex-col justify-between">
                <div>
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-xl font-bold text-slate-900">
                    Triple-Mode Digital Attendance Verification
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-xl">
                    Display a dynamic QR code at auditorium entrances, share a rotating unique attendance code on screen, or mark attendance manually by student roll number. Every submission checks active registration before recording.
                  </p>
                </div>
                <div className="mt-6 pt-5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600">
                  <div>
                    <span className="font-semibold text-slate-900 block">QR Code Scan</span>
                    Camera & image scan via html5-qrcode
                  </div>
                  <div>
                    <span className="font-semibold text-slate-900 block">Unique Event Code</span>
                    SHA-256 verified token check-in
                  </div>
                  <div>
                    <span className="font-semibold text-slate-900 block">Manual Roster</span>
                    Faculty search & status overrides
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-7">
                <div className="w-10 h-10 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center mb-4">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h3 className="font-display text-xl font-bold text-slate-900">
                  Role-Based Access Control
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Administrators manage campus directories and analytics, Faculty coordinators run assigned events, and Students register and track personal attendance history.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-7">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                  <Users className="w-5 h-5" />
                </div>
                <h3 className="font-display text-xl font-bold text-slate-900">
                  Student & Capacity Control
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Filter students by department and academic year, enforce maximum registration limits, and block duplicate signups at the database layer.
                </p>
              </div>

              <div className="md:col-span-2 rounded-2xl border border-slate-200 bg-white p-7 flex flex-col justify-between">
                <div>
                  <div className="w-10 h-10 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center mb-4">
                    <BarChart3 className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-xl font-bold text-slate-900">
                    Department Analytics, Excel & PDF Attendance Reports
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-xl">
                    Inspect event-wise, student-wise, and department-wise turnout percentages with interactive charts. Export clean Excel spreadsheets, formatted PDF reports, or print-ready attendance sheets in one click.
                  </p>
                </div>
                <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap gap-6 text-xs font-medium text-slate-700">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-blue-600" />
                    Excel (.xlsx) Export
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-blue-600" />
                    PDF Report Generation
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-blue-600" />
                    Print-Ready Roster View
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="workflow" className="py-16 lg:py-20 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-12">
              <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
                How It Works
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Four structured stages from event approval to final attendance certification.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {[
                {
                  step: '01. Publish & Assign',
                  desc: 'Administrators or faculty create an event, upload its poster, set capacity limits, and generate a unique check-in code.',
                },
                {
                  step: '02. Student Registration',
                  desc: 'Students browse upcoming campus events, register with one click, and receive instant confirmation notifications.',
                },
                {
                  step: '03. Digital Check-In',
                  desc: 'At the venue, students scan the event QR code or enter the attendance code while faculty monitor live rosters.',
                },
                {
                  step: '04. Analytics & Reports',
                  desc: 'Track participation rates by department and export event-wise or student-wise PDF and Excel attendance reports.',
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="p-6 rounded-2xl border border-slate-200 bg-slate-50/60 flex flex-col justify-between"
                >
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900">{item.step}</h3>
                    <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Contact Section */}
        <section id="contact" className="py-16 lg:py-20 bg-slate-50 border-t border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid lg:grid-cols-12 gap-10">
              <div className="lg:col-span-5 space-y-6">
                <div>
                  <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
                    Campus Event Coordination Office
                  </h2>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Need help setting up faculty access, department student rosters, or venue QR check-ins? Reach out to our academic event desk.
                  </p>
                </div>

                <div className="space-y-4 text-sm text-slate-700">
                  <div className="flex items-start gap-3">
                    <Mail className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-900">Official Email</p>
                      <p>{settings.contactEmail}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Phone className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-900">Helpdesk Telephone</p>
                      <p className="tabular-nums">{settings.contactPhone}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <MapPin className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-900">Campus Address</p>
                      <p>{settings.campusAddress}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7">
                <form
                  onSubmit={handleContactSubmit}
                  className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-4"
                >
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    Send an Inquiry
                  </h3>
                  {contactSent && (
                    <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
                      <ClipboardCheck className="w-4 h-4 shrink-0" />
                      Thank you. Your message has been received by the coordination desk.
                    </div>
                  )}
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={contactForm.name}
                        onChange={(e) => setContactForm((p) => ({ ...p, name: e.target.value }))}
                        placeholder="e.g. Aarav Sharma"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        College Email
                      </label>
                      <input
                        type="email"
                        required
                        value={contactForm.email}
                        onChange={(e) => setContactForm((p) => ({ ...p, email: e.target.value }))}
                        placeholder="student@ghristu.edu.in"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Message
                    </label>
                    <textarea
                      required
                      rows={4}
                      value={contactForm.message}
                      onChange={(e) => setContactForm((p) => ({ ...p, message: e.target.value }))}
                      placeholder="Describe your event, department, or support inquiry..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors"
                  >
                    Submit Inquiry
                  </button>
                </form>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="bg-slate-950 text-slate-400 border-t border-slate-800 py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 text-slate-200 font-display font-semibold">
            <GraduationCap className="w-4 h-4 text-blue-400" />
            <span>{settings.collegeName}</span>
          </div>
          <div className="flex items-center gap-6">
            <a href="#events" className="hover:text-white transition-colors">Events</a>
            <a href="#features" className="hover:text-white transition-colors">Features</a>
            <button type="button" onClick={() => onNavigate('login')} className="hover:text-white transition-colors">
              Portal Login
            </button>
          </div>
          <p className="text-slate-500">
            © {new Date().getFullYear()} College Event Attendance Management System
          </p>
        </div>
      </footer>
    </div>
  );
}
