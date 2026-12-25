'use client';

import dynamic from 'next/dynamic';
import { memo, type ComponentProps, type CSSProperties } from 'react';
import { insetVars } from '@/lib/maps/insets';
import { MapSkeleton } from '@/components/shared/MapSkeleton';

const MapImpl = dynamic(() => import('@/components/shared/Map'), {
  ssr: false,
  loading: () => <MapSkeleton />,
});

export type { MapMarker, MapInsets, MapCameraCommand, MapController } from '@/components/shared/Map';

const HOST_STYLES = '.map-view-host{position:relative;height:100%;width:100%;min-height:inherit}';

const MapView = memo(function MapView(props: ComponentProps<typeof MapImpl>) {
  return (
    // The variables are set here too so the chunk-loading state respects them.
    <div className="map-view-host" style={insetVars(props.insets) as CSSProperties}>
      <MapImpl {...props} />
      <style>{HOST_STYLES}</style>
    </div>
  );
});

export default MapView;
