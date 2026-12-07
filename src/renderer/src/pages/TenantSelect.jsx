import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Button } from 'primereact/button';
import { Toolbar } from 'primereact/toolbar';
import { ScrollPanel } from 'primereact/scrollpanel';
import { Card } from 'primereact/card';
import { Avatar } from 'primereact/avatar';
import Brand from '../components/Brand';
import Progress from '../components/Progress';

TenantSelect.propTypes = {
    onSelectTenant: PropTypes.func.isRequired,
    hwId: PropTypes.string
};

export default function TenantSelect({ onSelectTenant, hwId }) {
    const [loading, setLoading] = useState(true);
    const [tenants, setTenants] = useState([]);
    const [customerName, setCustomerName] = useState('');
    const [error, setError] = useState('');

    const loadTenants = async () => {
        setLoading(true);
        setError('');
        try {
            const res = await window.api.licenseGetTenants();
            if (!res?.valid) {
                setTenants([]);
                setError(res?.reason || 'License enrollment is not valid or has no active tenants.');
                return;
            }
            setCustomerName(res.customerName || '');
            setTenants(Array.isArray(res.tenants) ? res.tenants : []);
        } catch (err) {
            setError(err?.message || 'Failed to load enrolled tenants.');
            setTenants([]);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadTenants();
    }, [hwId]);

    const startContent = <Brand />;
    const endContent = (
        <Button label="Refresh" icon="pi pi-refresh" onClick={loadTenants} className="p-button-info p-2" />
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
            <main className="flex-1 overflow-hidden flex flex-column" style={{ minHeight: 0 }}>
                <ScrollPanel style={{ width: '100%', height: '100%' }}>
                    <div className="p-4 flex flex-column align-items-center gap-3">
                        <div className="text-center">
                            <h2 className="m-0">Select Tenant</h2>
                            {customerName && (
                                <p className="mt-1 mb-0 text-color-secondary">
                                    Enrollment: <strong>{customerName}</strong>
                                </p>
                            )}
                        </div>

                        {loading && (
                            <div className="py-4">
                                <Progress visible={true} message="Loading enrolled tenants..." />
                            </div>
                        )}

                        {!loading && error && (
                            <Card className="w-full" style={{ maxWidth: '520px' }}>
                                <div className="text-center text-red-500 font-semibold">{error}</div>
                            </Card>
                        )}

                        {!loading && !error && tenants.length === 0 && (
                            <Card className="w-full" style={{ maxWidth: '520px' }}>
                                <div className="text-center text-color-secondary">
                                    No tenants are linked to this enrollment yet. Link a tenant in Ark License Service
                                    and tap Refresh.
                                </div>
                            </Card>
                        )}

                        {!loading && tenants.length > 0 && (
                            <div className="flex flex-column gap-2 w-full" style={{ maxWidth: '520px' }}>
                                {tenants.map((tenant) => (
                                    <Card
                                        key={tenant.tenantId}
                                        className="cursor-pointer shadow-2 hover:surface-100"
                                        onClick={() => onSelectTenant(tenant)}
                                        pt={{ body: { className: 'p-3' }, content: { className: 'p-0' } }}
                                    >
                                        <div className="flex align-items-center justify-content-between gap-3">
                                            <div className="flex align-items-center gap-3">
                                                <Avatar icon="pi pi-building" shape="circle" size="large" />
                                                <div>
                                                    <div className="font-bold text-lg">{tenant.tenantName}</div>
                                                    <div className="text-sm text-color-secondary">
                                                        Code: {tenant.tenantCode}
                                                    </div>
                                                </div>
                                            </div>
                                            <i className="pi pi-chevron-right text-color-secondary" />
                                        </div>
                                    </Card>
                                ))}
                            </div>
                        )}
                    </div>
                </ScrollPanel>
            </main>
        </React.Fragment>
    );
}
