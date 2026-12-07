import React, { useEffect } from 'react';
import PropTypes from 'prop-types';
import { Button } from 'primereact/button';
import { Toolbar } from 'primereact/toolbar';
import Brand from '../components/Brand';
import { ScrollPanel } from 'primereact/scrollpanel';
import Progress from '../components/Progress';

Activation.propTypes = {
    onActivate: PropTypes.func.isRequired,
    onPoll: PropTypes.func.isRequired,
    onProceed: PropTypes.func.isRequired,
    isActive: PropTypes.bool.isRequired,
    licenseState: PropTypes.string.isRequired,
    requestCode: PropTypes.string,
    hwId: PropTypes.string,
    activationMessage: PropTypes.string
};

export default function Activation({
    onProceed,
    isActive,
    onActivate,
    onPoll,
    licenseState,
    requestCode,
    hwId,
    activationMessage
}) {
    const startContent = <Brand />;

    useEffect(() => {
        if (isActive) {
            onProceed();
        }
    }, [isActive, onProceed]);

    useEffect(() => {
        if (licenseState !== 'PENDING') {
            return;
        }
        const timer = setInterval(() => {
            onPoll();
        }, 5000);
        return () => clearInterval(timer);
    }, [licenseState, onPoll]);

    const endContent = (
        <React.Fragment>
            {licenseState === 'PENDING' && (
                <Button label="Check Now" onClick={onPoll} className="p-button-info p-2" />
            )}
            {(licenseState === 'REJECTED' || licenseState === 'ERROR') && (
                <Button label="Retry Request" onClick={onActivate} className="p-button-success p-2" />
            )}
        </React.Fragment>
    );

    return (
        <React.Fragment>
            <header className="p-0 flex-shrink-0">
                <Toolbar
                    start={startContent}
                    end={endContent}
                    style={{ backgroundImage: 'linear-gradient(to left, var(--blue-50), var(--blue-100))' }}
                />
            </header>
            <main
                className="flex-1 overflow-hidden flex flex-column justify-content-center align-items-center"
                style={{ minHeight: 0 }}
            >
                <ScrollPanel
                    style={{
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        alignItems: 'center'
                    }}
                >
                    {licenseState === 'CHECKING' && (
                        <div className="surface-card py-3 px-4 flex flex-column justify-content-center align-items-center">
                            <Progress visible={true} message="Checking device license..." />
                        </div>
                    )}

                    {licenseState === 'PENDING' && (
                        <div className="surface-card p-4 border-round shadow-2 flex flex-column justify-content-center align-items-center text-center gap-3">
                            <h2 className="m-0">Device Activation Pending</h2>
                            <p className="m-0 text-color-secondary">
                                Approve this device in Ark License Service Admin UI to continue.
                            </p>
                            {requestCode && (
                                <div className="p-3 surface-100 border-round">
                                    <div className="text-sm text-color-secondary mb-1">Request Code</div>
                                    <div className="text-2xl font-bold font-monospace">{requestCode}</div>
                                </div>
                            )}
                            {hwId && (
                                <div className="text-sm text-color-secondary">
                                    Machine ID: <code className="font-monospace">{hwId}</code>
                                </div>
                            )}
                            <div className="text-xs text-color-secondary">
                                Checking automatically every 5 seconds...
                            </div>
                        </div>
                    )}

                    {(licenseState === 'REJECTED' || licenseState === 'ERROR') && (
                        <div className="surface-card p-4 border-round shadow-2 flex flex-column justify-content-center align-items-center text-center gap-2">
                            <p className="m-0 font-semibold text-red-500">
                                {activationMessage || 'This device is not activated.'}
                            </p>
                            {hwId && (
                                <div className="text-sm text-color-secondary">
                                    Machine ID: <code className="font-monospace">{hwId}</code>
                                </div>
                            )}
                            <p className="m-0">Please press Retry Request to try again.</p>
                        </div>
                    )}
                </ScrollPanel>
            </main>
        </React.Fragment>
    );
}
