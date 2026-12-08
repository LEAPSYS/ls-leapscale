import React from 'react';

const appVersion = import.meta.env.VITE_APP_VERSION || '1.0.0';

export default function Brand() {
    return (
        <React.Fragment>
            <h2 className="m-0 text-blue-900">LEAPSCALE</h2>
            <span className="pl-2">{appVersion}</span>
        </React.Fragment>
    );
}
