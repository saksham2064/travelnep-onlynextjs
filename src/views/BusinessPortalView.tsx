'use client';

import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  MessageSquare,
  Plus,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { CloudinaryImageUploader } from '../components/CloudinaryImageUploader.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import { formatCurrency, safeExternalHttpUrl, safeImageUrl } from '../data/nepalData.ts';
import type { Business, BusinessCategory, BusinessPriceRange } from '../types/index.ts';

const CATEGORIES: BusinessCategory[] = [
  'Hotel',
  'Restaurant',
  'Trekking Agency',
  'Guide',
  'Transport',
];

const PRICE_RANGES: Array<{ value: BusinessPriceRange; label: string }> = [
  { value: 'budget', label: 'Budget' },
  { value: 'mid-range', label: 'Mid-range' },
  { value: 'premium', label: 'Premium' },
];

interface ListingFormState {
  name: string;
  category: BusinessCategory;
  region: string;
  destinationSlug: string;
  description: string;
  priceRange: BusinessPriceRange;
  minPriceNpr: string;
  maxPriceNpr: string;
  contactPhone: string;
  whatsapp: string;
  bookingUrl: string;
  bookingInstructions: string;
  openingHours: string;
  facilities: string;
  services: string;
  lat: string;
  lng: string;
  imageUrl: string;
  imagePublicId: string;
  availabilityNote: string;
}

function emptyForm(defaultDest: { slug: string; region: string; lat: number; lng: number }): ListingFormState {
  return {
    name: '',
    category: 'Hotel',
    region: defaultDest.region,
    destinationSlug: defaultDest.slug,
    description: '',
    priceRange: 'mid-range',
    minPriceNpr: '2500',
    maxPriceNpr: '6500',
    contactPhone: '',
    whatsapp: '',
    bookingUrl: '',
    bookingInstructions: 'Direct phone or WhatsApp confirmation recommended.',
    openingHours: 'Daily 06:00 – 22:00',
    facilities: 'Wi-Fi, Hot shower',
    services: 'Airport pickup, Luggage storage',
    lat: String(defaultDest.lat),
    lng: String(defaultDest.lng),
    imageUrl: '',
    imagePublicId: '',
    availabilityNote: '',
  };
}

function formFromBusiness(b: Business): ListingFormState {
  return {
    name: b.name,
    category: b.category,
    region: b.region,
    destinationSlug: b.destinationSlug,
    description: b.description,
    priceRange: b.priceRange,
    minPriceNpr: String(b.minPriceNpr),
    maxPriceNpr: String(b.maxPriceNpr),
    contactPhone: b.contactPhone,
    whatsapp: b.whatsapp,
    bookingUrl: b.bookingUrl,
    bookingInstructions: b.bookingInstructions,
    openingHours: b.openingHours,
    facilities: b.facilities.join(', '),
    services: b.services.join(', '),
    lat: String(b.lat),
    lng: String(b.lng),
    imageUrl: b.imageUrl,
    imagePublicId: b.imagePublicId || '',
    availabilityNote: b.availabilityNote,
  };
}

function splitCsv(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);
}

export const BusinessPortalView: React.FC = () => {
  const {
    user,
    signInWithGoogle,
    destinations,
    businesses,
    reviews,
    createBusiness,
    updateBusiness,
    deleteBusiness,
    replyToReview,
    navigate,
    showToast,
  } = useApp();

  const defaultDest = destinations[0] ?? {
    slug: 'pokhara-phewa-lake',
    region: 'Gandaki',
    lat: 28.2096,
    lng: 83.9856,
  };

  const ownedListings = useMemo(
    () => (user ? businesses.filter((b) => !b.isSeed && b.ownerId === user.uid) : []),
    [businesses, user]
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ListingFormState>(() => emptyForm(defaultDest));
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [savingReplyId, setSavingReplyId] = useState<string | null>(null);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-5">
        <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 mx-auto flex items-center justify-center text-slate-700">
          <Building2 className="w-6 h-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Business Partner Portal
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          List your Nepal hotel, teahouse, restaurant, licensed guide service, trekking agency, or
          transport operator. Every listing is manually verified by an admin before appearing in the
          public directory.
        </p>
        <button
          type="button"
          onClick={() => void signInWithGoogle()}
          className="inline-flex items-center px-5 py-2.5 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors"
        >
          Sign in with Google to manage listings
        </button>
      </div>
    );
  }

  const startCreate = () => {
    setEditingId(null);
    setForm(emptyForm(defaultDest));
    setFormError(null);
    setFormOpen(true);
  };

  const startEdit = (b: Business) => {
    setEditingId(b.id);
    setForm(formFromBusiness(b));
    setFormError(null);
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const lat = Number(form.lat);
    const lng = Number(form.lng);
    if (!Number.isFinite(lat) || lat < 26 || lat > 31 || !Number.isFinite(lng) || lng < 80 || lng > 89) {
      setFormError('Coordinates must fall inside Nepal bounds: latitude 26–31, longitude 80–89.');
      return;
    }

    const minP = Math.max(0, Math.round(Number(form.minPriceNpr) || 0));
    const maxP = Math.max(0, Math.round(Number(form.maxPriceNpr) || 0));
    if (maxP < minP) {
      setFormError('Maximum price (NPR) must be greater than or equal to minimum price.');
      return;
    }

    const rawBookingUrl = form.bookingUrl.trim();
    const safeBooking = rawBookingUrl ? safeExternalHttpUrl(rawBookingUrl) : '';
    if (rawBookingUrl && !safeBooking) {
      setFormError('Booking URL must be a valid https:// or http:// URL without embedded credentials.');
      return;
    }

    const rawImageUrl = form.imageUrl.trim();
    const safeImage = rawImageUrl ? safeImageUrl(rawImageUrl) : '';
    if (rawImageUrl && !safeImage) {
      setFormError('Image URL must be an https://, http://, or /images/... path.');
      return;
    }

    const payload = {
      name: form.name.trim(),
      category: form.category,
      region: form.region.trim(),
      destinationSlug: form.destinationSlug,
      description: form.description.trim(),
      priceRange: form.priceRange,
      minPriceNpr: minP,
      maxPriceNpr: maxP,
      contactPhone: form.contactPhone.trim(),
      whatsapp: form.whatsapp.trim(),
      bookingUrl: safeBooking ?? '',
      bookingInstructions: form.bookingInstructions.trim(),
      openingHours: form.openingHours.trim(),
      facilities: splitCsv(form.facilities),
      services: splitCsv(form.services),
      lat,
      lng,
      imageUrl: safeImage ?? '',
      imagePublicId: form.imagePublicId.trim() || undefined,
      availabilityNote: form.availabilityNote.trim(),
    };

    setSubmitting(true);
    try {
      if (editingId) {
        await updateBusiness(editingId, payload);
      } else {
        await createBusiness(payload);
      }
      setFormOpen(false);
      setEditingId(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save listing.';
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (reviewId: string) => {
    const text = (replyDrafts[reviewId] ?? '').trim();
    if (!text) return;
    setSavingReplyId(reviewId);
    try {
      await replyToReview(reviewId, text);
      setReplyDrafts((prev) => ({ ...prev, [reviewId]: '' }));
    } finally {
      setSavingReplyId(null);
    }
  };

  const statusMeta = (status: Business['verificationStatus']) => {
    if (status === 'verified') {
      return {
        label: 'Verified · Public',
        icon: <CheckCircle2 className="w-3.5 h-3.5 text-teal-700" />,
        className: 'text-teal-800',
      };
    }
    if (status === 'rejected') {
      return {
        label: 'Rejected · Edit to resubmit',
        icon: <XCircle className="w-3.5 h-3.5 text-red-700" />,
        className: 'text-red-800',
      };
    }
    return {
      label: 'Pending admin verification',
      icon: <Clock className="w-3.5 h-3.5 text-amber-800" />,
      className: 'text-amber-900',
    };
  };

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900 tracking-tight">
            Business Partner Portal
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Submit and maintain verified tourism listings. Any edit returns a listing to pending
            review until re-approved by an admin.
          </p>
        </div>
        <button
          type="button"
          onClick={formOpen ? () => setFormOpen(false) : startCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          {formOpen ? 'Close editor' : 'Add new listing'}
        </button>
      </div>

      {/* Add / Edit Listing Form */}
      {formOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {editingId ? 'Edit listing' : 'Submit a new Nepal business listing'}
              </h2>
              <p className="text-xs text-amber-900 mt-0.5">
                {editingId
                  ? 'Saving changes resets verification status to pending for admin re-review.'
                  : 'New submissions appear in the public directory once verified by an admin.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="text-xs font-medium text-slate-700">
              Business name *
              <input
                type="text"
                required
                minLength={2}
                maxLength={140}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Lakeside Heritage Inn"
                className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700">
              Category *
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as BusinessCategory })}
                className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs font-medium text-slate-700">
              Primary destination *
              <select
                value={form.destinationSlug}
                onChange={(e) => {
                  const slug = e.target.value;
                  const match = destinations.find((d) => d.slug === slug);
                  setForm({
                    ...form,
                    destinationSlug: slug,
                    region: match?.region || form.region,
                    lat: match ? String(match.lat) : form.lat,
                    lng: match ? String(match.lng) : form.lng,
                  });
                }}
                className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {destinations.map((d) => (
                  <option key={d.slug} value={d.slug}>
                    {d.name} ({d.region})
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs font-medium text-slate-700">
              Region *
              <input
                type="text"
                required
                maxLength={80}
                value={form.region}
                onChange={(e) => setForm({ ...form, region: e.target.value })}
                className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700">
              Price tier *
              <select
                value={form.priceRange}
                onChange={(e) =>
                  setForm({ ...form, priceRange: e.target.value as BusinessPriceRange })
                }
                className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {PRICE_RANGES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-medium text-slate-700">
                Min NPR *
                <input
                  type="number"
                  min={0}
                  required
                  value={form.minPriceNpr}
                  onChange={(e) => setForm({ ...form, minPriceNpr: e.target.value })}
                  className="mt-1.5 w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-200 rounded-lg"
                />
              </label>
              <label className="text-xs font-medium text-slate-700">
                Max NPR *
                <input
                  type="number"
                  min={0}
                  required
                  value={form.maxPriceNpr}
                  onChange={(e) => setForm({ ...form, maxPriceNpr: e.target.value })}
                  className="mt-1.5 w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-200 rounded-lg"
                />
              </label>
            </div>
          </div>

          <label className="block text-xs font-medium text-slate-700">
            Description *
            <textarea
              rows={3}
              required
              minLength={15}
              maxLength={2000}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Describe what travelers can expect, location landmarks, license credentials, and typical seasonal availability."
              className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="text-xs font-medium text-slate-700">
              Contact phone *
              <input
                type="text"
                required
                maxLength={40}
                value={form.contactPhone}
                onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                placeholder="+977-61-460000"
                className="mt-1.5 w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700">
              WhatsApp
              <input
                type="text"
                maxLength={40}
                value={form.whatsapp}
                onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                placeholder="+977-9800000000"
                className="mt-1.5 w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700">
              Booking / Website URL
              <input
                type="url"
                maxLength={500}
                value={form.bookingUrl}
                onChange={(e) => setForm({ ...form, bookingUrl: e.target.value })}
                placeholder="https://example.com"
                className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700">
              Opening hours
              <input
                type="text"
                maxLength={140}
                value={form.openingHours}
                onChange={(e) => setForm({ ...form, openingHours: e.target.value })}
                className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700">
              Latitude (26–31) *
              <input
                type="number"
                step="0.0001"
                min={26}
                max={31}
                required
                value={form.lat}
                onChange={(e) => setForm({ ...form, lat: e.target.value })}
                className="mt-1.5 w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700">
              Longitude (80–89) *
              <input
                type="number"
                step="0.0001"
                min={80}
                max={89}
                required
                value={form.lng}
                onChange={(e) => setForm({ ...form, lng: e.target.value })}
                className="mt-1.5 w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700">
              Facilities (comma-separated)
              <input
                type="text"
                value={form.facilities}
                onChange={(e) => setForm({ ...form, facilities: e.target.value })}
                placeholder="Wi-Fi, Hot shower, Rooftop view"
                className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700">
              Services (comma-separated)
              <input
                type="text"
                value={form.services}
                onChange={(e) => setForm({ ...form, services: e.target.value })}
                placeholder="Guided treks, Permit assistance"
                className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              />
            </label>

            <label className="text-xs font-medium text-slate-700">
              Seasonal availability note
              <input
                type="text"
                maxLength={400}
                value={form.availabilityNote}
                onChange={(e) => setForm({ ...form, availabilityNote: e.target.value })}
                placeholder="e.g. Open year-round; peak Oct–Nov"
                className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              />
            </label>
          </div>

          <label className="block text-xs font-medium text-slate-700">
            Direct booking instructions
            <input
              type="text"
              maxLength={600}
              value={form.bookingInstructions}
              onChange={(e) => setForm({ ...form, bookingInstructions: e.target.value })}
              className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            />
          </label>

          <CloudinaryImageUploader
            folder="nepal-companion/businesses"
            imageUrl={form.imageUrl}
            imagePublicId={form.imagePublicId || undefined}
            label="Business photo (Cloudinary signed upload)"
            onChange={({ imageUrl, imagePublicId }) =>
              setForm((prev) => ({
                ...prev,
                imageUrl,
                imagePublicId: imagePublicId ?? '',
              }))
            }
          />

          {formError && <p className="text-xs text-red-700 font-medium">{formError}</p>}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
              }}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
            >
              {submitting
                ? 'Saving…'
                : editingId
                  ? 'Save & queue for re-verification'
                  : 'Submit for verification'}
            </button>
          </div>
        </form>
      )}

      {/* Owner Listings */}
      {ownedListings.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="font-display text-base font-semibold text-slate-900">
            You haven&apos;t submitted any listings yet
          </p>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Add your business to appear alongside curated Nepal destinations, receive direct
            traveler enquiries, and respond to verified customer reviews.
          </p>
          <button
            type="button"
            onClick={startCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            Create first listing
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {ownedListings.map((b) => {
            const st = statusMeta(b.verificationStatus);
            const bizReviews = reviews.filter(
              (r) => !r.isSeed && r.targetType === 'business' && r.targetId === b.id
            );

            return (
              <article
                key={b.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="grid md:grid-cols-[220px_1fr]">
                  <div className="h-44 md:h-auto bg-slate-100 overflow-hidden">
                    <SafeImage
                      src={b.imageUrl}
                      alt={b.name}
                      label={b.name}
                      sublabel={b.category}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className={`inline-flex items-center gap-1.5 text-xs font-medium ${st.className}`}>
                          {st.icon}
                          {st.label}
                        </div>
                        <h2 className="font-display text-xl font-semibold text-slate-900 mt-1">
                          {b.name}
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {b.category} · {b.region} · {b.destinationSlug} ·{' '}
                          <span className="font-mono-num">
                            {formatCurrency(b.minPriceNpr, 'NPR')}–{formatCurrency(b.maxPriceNpr, 'NPR')}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => navigate({ page: 'businessDetail', id: b.id })}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {b.verificationStatus === 'verified' ? 'View' : 'Preview'}
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(b)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        {confirmDeleteId === b.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                void deleteBusiness(b.id);
                              }}
                              className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg"
                            >
                              Confirm delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(b.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-500 hover:text-red-700 border border-slate-200 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed">{b.description}</p>

                    <div className="flex flex-wrap items-center gap-5 pt-2 border-t border-slate-100 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <Eye className="w-3.5 h-3.5 text-slate-400" />
                        <strong className="font-mono-num text-slate-900">{b.viewCount}</strong> views
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
                        <strong className="font-mono-num text-slate-900">{b.enquiryCount}</strong>{' '}
                        enquiries
                      </span>
                      <span className="font-mono-num text-slate-500">
                        {b.lat.toFixed(4)}°N, {b.lng.toFixed(4)}°E
                      </span>
                    </div>

                    {/* Customer Reviews + Owner Reply Box */}
                    {bizReviews.length > 0 && (
                      <div className="pt-4 border-t border-slate-100 space-y-3">
                        <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                          Customer reviews ({bizReviews.length})
                        </h3>
                        {bizReviews.map((rev) => (
                          <div
                            key={rev.id}
                            className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-slate-900">
                                {rev.title} ·{' '}
                                <span className="font-mono-num">{rev.rating}/5</span>
                              </span>
                              <span className="text-slate-500">{rev.authorName}</span>
                            </div>
                            <p className="text-slate-700 leading-relaxed">{rev.body}</p>
                            {rev.businessResponse && (
                              <div className="p-2.5 bg-white border border-slate-200 rounded-md text-slate-700">
                                <span className="font-semibold text-teal-800">Your reply: </span>
                                {rev.businessResponse}
                              </div>
                            )}
                            <div className="flex items-center gap-2 pt-1">
                              <input
                                type="text"
                                maxLength={800}
                                value={replyDrafts[rev.id] ?? ''}
                                onChange={(e) =>
                                  setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))
                                }
                                placeholder={
                                  rev.businessResponse ? 'Update public reply…' : 'Write a public reply…'
                                }
                                className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                              />
                              <button
                                type="button"
                                disabled={savingReplyId === rev.id || !(replyDrafts[rev.id] ?? '').trim()}
                                onClick={() => void handleReply(rev.id)}
                                className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md disabled:opacity-50"
                              >
                                {savingReplyId === rev.id ? 'Saving…' : 'Reply'}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
