'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Trash2, Upload } from 'lucide-react';
import { safeImageUrl } from '../data/nepalData.ts';
import { useWallet } from '../context/WalletContext.tsx';
import { SafeImage } from './SafeImage.tsx';

interface CloudinaryImageUploaderProps {
  folder:
    | 'nepal-companion/businesses'
    | 'nepal-companion/destinations'
    | 'nepal-companion/stories'
    | 'nepal-companion/billing';
  imageUrl: string;
  imagePublicId?: string;
  label?: string;
  onChange: (next: { imageUrl: string; imagePublicId?: string }) => void;
}

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const CloudinaryImageUploader: React.FC<CloudinaryImageUploaderProps> = ({
  folder,
  imageUrl,
  imagePublicId,
  label = 'Listing photo (Cloudinary)',
  onChange,
}) => {
  const { getAuthHeaders } = useWallet();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState(imageUrl);

  useEffect(() => {
    setManualUrl(imageUrl);
  }, [imageUrl]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);

    if (!ALLOWED_TYPES.has(file.type)) {
      setError('Allowed formats: JPG, PNG, or WebP.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('Maximum file size is 5 MB.');
      return;
    }

    setUploading(true);
    try {
      const headers = await getAuthHeaders();
      const signRes = await fetch('/api/v1/cloudinary/sign', {
        method: 'POST',
        headers,
        body: JSON.stringify({ folder }),
      });
      const signData = (await signRes.json()) as {
        error?: string;
        uploadUrl?: string;
        apiKey?: string;
        timestamp?: number;
        signature?: string;
        folder?: string;
        allowedFormats?: string;
        context?: string;
      };
      if (!signRes.ok || !signData.uploadUrl || !signData.signature) {
        setError(signData.error || 'Could not obtain Cloudinary upload signature.');
        return;
      }

      const fd = new FormData();
      fd.append('file', file);
      fd.append('api_key', signData.apiKey || '');
      fd.append('timestamp', String(signData.timestamp || ''));
      fd.append('signature', signData.signature);
      fd.append('folder', signData.folder || folder);
      fd.append('allowed_formats', signData.allowedFormats || 'jpg,jpeg,png,webp');
      if (signData.context) fd.append('context', signData.context);

      const uploadRes = await fetch(signData.uploadUrl, { method: 'POST', body: fd });
      const uploadJson = (await uploadRes.json()) as {
        secure_url?: string;
        public_id?: string;
        error?: { message?: string };
      };
      const safeUploaded = safeImageUrl(uploadJson.secure_url);
      if (!uploadRes.ok || !safeUploaded) {
        setError(uploadJson.error?.message || 'Cloudinary upload returned an invalid image URL.');
        return;
      }

      setManualUrl(safeUploaded);
      onChange({ imageUrl: safeUploaded, imagePublicId: uploadJson.public_id });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = async () => {
    setError(null);
    if (imagePublicId && imagePublicId.startsWith('nepal-companion/')) {
      setRemoving(true);
      try {
        const headers = await getAuthHeaders();
        await fetch('/api/v1/cloudinary/delete', {
          method: 'POST',
          headers,
          body: JSON.stringify({ publicId: imagePublicId }),
        });
      } catch {
        // still clear reference locally
      } finally {
        setRemoving(false);
      }
    }
    setManualUrl('');
    onChange({ imageUrl: '', imagePublicId: '' });
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-slate-700">{label}</label>
        <span className="text-[11px] text-slate-500">JPG, PNG, WebP · max 5 MB</span>
      </div>

      <div className="grid sm:grid-cols-[140px_1fr] gap-3 items-start">
        <div className="h-24 w-full sm:w-[140px] rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
          <SafeImage
            src={imageUrl}
            alt="Image preview"
            label="Preview"
            sublabel="Cloudinary"
            className="w-full h-full object-cover"
          />
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFile}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              {uploading ? 'Uploading…' : 'Upload to Cloudinary'}
            </button>
            {imageUrl && (
              <button
                type="button"
                disabled={removing}
                onClick={() => void handleRemove()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-700 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>

          <input
            type="text"
            value={manualUrl}
            onChange={(e) => {
              const v = e.target.value;
              setManualUrl(v);
              setError(null);
              onChange({ imageUrl: v.trim(), imagePublicId });
            }}
            placeholder="Or paste an https://res.cloudinary.com/... or /images/... path"
            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400"
          />

          {manualUrl.trim() && !safeImageUrl(manualUrl.trim()) && (
            <p className="text-xs text-red-700">
              Image URL must use https://, http://, or an /images/... path.
            </p>
          )}
          {error && <p className="text-xs text-red-700">{error}</p>}
        </div>
      </div>
    </div>
  );
};
