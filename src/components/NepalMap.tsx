'use client';

import React, { useEffect, useRef, useState } from 'react';
import type * as LeafletNS from 'leaflet';

export interface MapPin {
  id: string;
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  kind?: 'destination' | 'business' | 'stop';
  orderNumber?: number;
  onSelect?: () => void;
}

interface NepalMapProps {
  pins: MapPin[];
  routePolyline?: Array<[number, number]>;
  heightClass?: string;
  zoom?: number;
  center?: [number, number];
}

const NEPAL_CENTER: [number, number] = [28.25, 84.35];

function makeSafeMarkerIcon(L: typeof LeafletNS, pin: MapPin): LeafletNS.DivIcon {
  const isStop = pin.kind === 'stop' && typeof pin.orderNumber === 'number';
  const isBiz = pin.kind === 'business';
  const bg = isBiz ? '#0f766e' : '#b91c1c';
  const text = isStop ? String(Math.floor(pin.orderNumber!)) : isBiz ? 'B' : '';

  const el = document.createElement('div');
  el.style.width = isStop ? '28px' : isBiz ? '24px' : '18px';
  el.style.height = isStop ? '28px' : isBiz ? '24px' : '18px';
  el.style.borderRadius = '9999px';
  el.style.background = bg;
  el.style.border = '2.5px solid #ffffff';
  el.style.boxShadow = '0 2px 6px rgba(15, 23, 42, 0.35)';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.style.color = '#ffffff';
  el.style.fontSize = isStop ? '11px' : '10px';
  el.style.fontWeight = '700';
  el.style.fontFamily = '"JetBrains Mono", monospace';
  el.textContent = text;

  const size = isStop ? 28 : isBiz ? 24 : 18;
  return L.divIcon({
    html: el,
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2 - 4],
  });
}

function buildSafePopupNode(pin: MapPin): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.minWidth = '150px';
  wrap.style.fontFamily = '"Plus Jakarta Sans", sans-serif';

  const title = document.createElement('div');
  title.style.fontWeight = '600';
  title.style.fontSize = '13px';
  title.style.color = '#0f172a';
  title.textContent =
    pin.kind === 'stop' && pin.orderNumber
      ? `Stop ${pin.orderNumber}: ${pin.title}`
      : pin.title;
  wrap.appendChild(title);

  if (pin.subtitle) {
    const sub = document.createElement('div');
    sub.style.fontSize = '11px';
    sub.style.color = '#475569';
    sub.style.marginTop = '2px';
    sub.textContent = pin.subtitle;
    wrap.appendChild(sub);
  }

  if (pin.onSelect) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Open details';
    btn.style.marginTop = '8px';
    btn.style.fontSize = '11px';
    btn.style.fontWeight = '600';
    btn.style.color = '#b91c1c';
    btn.style.background = 'none';
    btn.style.border = 'none';
    btn.style.padding = '0';
    btn.style.cursor = 'pointer';
    btn.style.textDecoration = 'underline';
    btn.addEventListener('click', () => pin.onSelect?.());
    wrap.appendChild(btn);
  }

  return wrap;
}

export const NepalMap: React.FC<NepalMapProps> = ({
  pins,
  routePolyline,
  heightClass = 'h-80',
  zoom = 7,
  center = NEPAL_CENTER,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const leafletRef = useRef<typeof LeafletNS | null>(null);
  const mapRef = useRef<LeafletNS.Map | null>(null);
  const layerRef = useRef<LeafletNS.LayerGroup | null>(null);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!containerRef.current || mapRef.current) return;
      const mod = await import('leaflet');
      if (cancelled || !containerRef.current) return;
      const L = (mod.default ?? mod) as typeof LeafletNS;
      leafletRef.current = L;

      const map = L.map(containerRef.current, {
        center,
        zoom,
        scrollWheelZoom: false,
        attributionControl: true,
      });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(map);
      mapRef.current = map;
      layerRef.current = L.layerGroup().addTo(map);
      setMapReady(true);
    })();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerRef.current = null;
      }
      setMapReady(false);
    };
  }, []);

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const group = layerRef.current;
    if (!mapReady || !L || !map || !group) return;
    group.clearLayers();

    const bounds: Array<[number, number]> = [];
    for (const pin of pins) {
      if (!Number.isFinite(pin.lat) || !Number.isFinite(pin.lng)) continue;
      const marker = L.marker([pin.lat, pin.lng], {
        icon: makeSafeMarkerIcon(L, pin),
        title: pin.title,
      });
      marker.bindPopup(buildSafePopupNode(pin));
      marker.addTo(group);
      bounds.push([pin.lat, pin.lng]);
    }

    if (routePolyline && routePolyline.length >= 2) {
      L.polyline(routePolyline, {
        color: '#b91c1c',
        weight: 2.5,
        opacity: 0.8,
        dashArray: '6 6',
      }).addTo(group);
      for (const pt of routePolyline) bounds.push(pt);
    }

    if (bounds.length === 1) {
      map.setView(bounds[0], Math.max(zoom, 11));
    } else if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 12 });
    } else {
      map.setView(center, zoom);
    }
  }, [mapReady, pins, routePolyline, center, zoom]);

  return (
    <div
      ref={containerRef}
      className={`w-full rounded-xl border border-slate-200 overflow-hidden bg-slate-100 ${heightClass}`}
      aria-label="Interactive map of Nepal"
    />
  );
};
