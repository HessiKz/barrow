'use client';

import dynamic from 'next/dynamic';
import type { ComponentProps } from 'react';
import { MapSkeleton } from '@/components/shared/MapSkeleton';

const MapImpl = dynamic(() => import('@/components/shared/Map'), {
  ssr: false,
  loading: () => <MapSkeleton />,
});

export default function MapView(props: ComponentProps<typeof MapImpl>) {
  return (
    <div className="map-view-host">
      <MapImpl {...props} />
      <style>{`.map-view-host{position:relative;height:100%;width:100%;min-height:inherit}`}</style>
    </div>
  );
}
