import React, { useEffect, useRef, useState } from 'react';

const appVersion = import.meta.env.VITE_APP_VERSION || '1.0.0';
const isUat = (import.meta.env.VITE_APP_ENV || '').toLowerCase() === 'uat' || String(appVersion).includes('-uat');
const LONG_PRESS_MS = 10000;

export default function Brand() {
    const timerRef = useRef(null);
    const [pressing, setPressing] = useState(false);

    const cancelPress = () => {
        if (timerRef.current) {
            clearTimeout(timerRef.current);
            timerRef.current = null;
        }
        setPressing(false);
    };

    const startPress = (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        cancelPress();
        setPressing(true);
        timerRef.current = setTimeout(() => {
            timerRef.current = null;
            setPressing(false);
            window.api?.quitApp?.();
        }, LONG_PRESS_MS);
    };

    useEffect(() => cancelPress, []);

    return (
        <div
            className="flex align-items-center select-none cursor-pointer"
            style={{
                userSelect: 'none',
                WebkitUserSelect: 'none',
                touchAction: 'manipulation',
                opacity: pressing ? 0.55 : 1,
                transition: 'opacity 150ms ease'
            }}
            onPointerDown={startPress}
            onPointerUp={cancelPress}
            onPointerLeave={cancelPress}
            onPointerCancel={cancelPress}
            onContextMenu={(e) => e.preventDefault()}
            title="Hold to close application"
        >
            <h2 className="m-0 text-blue-900">LEAPSCALE</h2>
            <span className="pl-2">{appVersion}</span>
            {isUat && (
                <span className="ml-2 px-2 py-1 border-round text-xs font-bold" style={{ backgroundColor: '#f59e0b', color: '#ffffff' }}>
                    UAT
                </span>
            )}
        </div>
    );
}
