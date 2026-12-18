import React from 'react';
import PropTypes from 'prop-types';
import { Badge } from 'primereact/badge';
import { Button } from 'primereact/button';
import { Sidebar } from 'primereact/sidebar';
import { TabView, TabPanel } from 'primereact/tabview';
import { Toast } from 'primereact/toast';
import { Toolbar } from 'primereact/toolbar';
import Brand from '../components/Brand';
import apiService from '../services/apiService';

WorkOrderItems.propTypes = {
    jobCard: PropTypes.oneOfType([PropTypes.string, PropTypes.object]).isRequired,
    operation: PropTypes.oneOfType([PropTypes.string, PropTypes.object]).isRequired,
    hwId: PropTypes.string.isRequired,
    live: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    stable: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    portStatus: PropTypes.string,
    ports: PropTypes.arrayOf(PropTypes.string),
    selectedPort: PropTypes.string,
    onSelectPort: PropTypes.func,
    onRefreshPorts: PropTypes.func,
    onSelect: PropTypes.func.isRequired,
    onBack: PropTypes.func.isRequired
};

const getValue = (jobCard, keys, fallback = '-') => {
    if (typeof jobCard === 'string') return fallback;
    for (const key of keys) {
        if (jobCard?.[key] !== undefined && jobCard?.[key] !== null && jobCard[key] !== '') {
            return jobCard[key];
        }
    }
    return fallback;
};

const getItemKey = (item, index) => {
    if (typeof item === 'string') return item;
    return item?.idx ?? item?.item_code ?? index;
};

const formatQuantity = (value) => {
    const quantity = Number(value);
    return Number.isFinite(quantity) ? quantity.toFixed(3) : '-';
};

const getStatusColor = (status, isWeighed) => {
    if (!isWeighed) return 'var(--surface-400)';

    const normalizedStatus = String(status || '').toLowerCase();
    return ['red', 'failed', 'rejected', 'error'].includes(normalizedStatus) ? 'var(--red-500)' : 'var(--green-500)';
};

const getLotKey = (lot, fallbackIndex = 0) => `${lot?.lotNo || ''}-${lot?.batchNo || ''}-${lot?.barCode || lot?.qrCode || fallbackIndex}`;

const getBatchCode = (batch) => String(batch?.batch_no ?? batch?.name ?? '').trim();

export default function WorkOrderItems({ jobCard, operation, hwId, live, stable, portStatus, ports = [], selectedPort = '', onSelectPort, onRefreshPorts, onSelect, onBack }) {
    const [items, setItems] = React.useState([]);
    const [loading, setLoading] = React.useState(false);
    const [error, setError] = React.useState('');
    const [selectedItem, setSelectedItem] = React.useState(null);
    const [weighedItems, setWeighedItems] = React.useState({});
    const [batchesByItem, setBatchesByItem] = React.useState({});
    const [batchLoading, setBatchLoading] = React.useState({});
    const [selectedBatches, setSelectedBatches] = React.useState({});
    const [barcodesByItem, setBarcodesByItem] = React.useState({});
    const [barcodeLoading, setBarcodeLoading] = React.useState({});
    const [selectedBarcodes, setSelectedBarcodes] = React.useState({});
    const [pickedBarcodesByItem, setPickedBarcodesByItem] = React.useState({});
    const [activeTabIndex, setActiveTabIndex] = React.useState(0);
    const [portDrawerVisible, setPortDrawerVisible] = React.useState(false);
    const toast = React.useRef(null);
    const scrollContainerRef = React.useRef(null);
    const dragStateRef = React.useRef({ active: false, startY: 0, startScrollTop: 0, didDrag: false });
    const jobCardName = typeof jobCard === 'string' ? jobCard : getValue(jobCard, ['name', 'jobCardNo', 'jobCardNumber', 'id'], 'Job Card');
    const workOrder = getValue(jobCard, ['work_order', 'workOrder']);
    const operationName = typeof operation === 'string' ? operation : getValue(operation, ['name', 'operationName', 'operationCode'], '');

    React.useEffect(() => {
        const fetchWorkOrderItems = async () => {
            if (!operationName || workOrder === '-') {
                setItems([]);
                setError('Operation or work order is missing.');
                return;
            }

            try {
                setLoading(true);
                setError('');
                const response = await apiService.getHmiData({
                    spRequest: {
                        paramFor: 'GET_WO_ITEMS',
                        param1: operationName,
                        param2: workOrder,
                        param3: 'string',
                        param4: 'string',
                        param5: 'string',
                        param6: 'string',
                        param7: 'string',
                        param8: 'string',
                        param9: 'string',
                        param10: 'string'
                    },
                    hmiDeviceRequest: {
                        hwId
                    }
                });
                const data = response?.data?.data || response?.data || response;
                setItems(Array.isArray(data) ? data : []);
            } catch (fetchError) {
                console.error('Error fetching work order items:', fetchError);
                setItems([]);
                setError('Unable to load work order items.');
            } finally {
                setLoading(false);
            }
        };

        fetchWorkOrderItems();
    }, [operationName, workOrder, hwId]);

    const allItemsWeighed = items.length > 0 && items.every((item, index) => weighedItems[getItemKey(item, index)] !== undefined);

    const handleAccept = () => {
        if (!selectedItem) return;
        setWeighedItems((prev) => ({ ...prev, [selectedItem.key]: stable }));
        setSelectedItem(null);
    };

    const fetchBarcodes = React.useCallback(
        async (rowData, batches) => {
            if (!rowData?.key || barcodesByItem[rowData.key]) return;

            const batchNos = (Array.isArray(batches) ? batches : []).map((batch) => batch?.batch_no ?? batch?.name).filter((val) => typeof val === 'string' && val.trim() !== '');

            if (batchNos.length === 0) {
                setBarcodesByItem((prev) => ({ ...prev, [rowData.key]: [] }));
                return;
            }

            try {
                setBarcodeLoading((prev) => ({ ...prev, [rowData.key]: true }));
                const searchCriteria = {
                    lotNo: batchNos.join(',')
                };
                if (rowData.itemCode) {
                    searchCriteria.productCode = rowData.itemCode;
                }
                const response = await apiService.searchHorizonLots(searchCriteria);
                const data = response?.data?.data || response?.data || response;
                setBarcodesByItem((prev) => ({ ...prev, [rowData.key]: Array.isArray(data) ? data : [] }));
            } catch (fetchError) {
                console.error('Error fetching lot details from horizon:', fetchError);
                setBarcodesByItem((prev) => ({ ...prev, [rowData.key]: [] }));
            } finally {
                setBarcodeLoading((prev) => ({ ...prev, [rowData.key]: false }));
            }
        },
        [barcodesByItem]
    );

    const fetchBatches = React.useCallback(
        async (rowData) => {
            if (!rowData?.key) return;
            if (batchesByItem[rowData.key]) {
                fetchBarcodes(rowData, batchesByItem[rowData.key]);
                return;
            }

            try {
                setBatchLoading((prev) => ({ ...prev, [rowData.key]: true }));
                const response = await apiService.getHmiData({
                    spRequest: {
                        paramFor: 'GET_BATCH_NO',
                        param1: workOrder,
                        param2: operationName,
                        param3: rowData.itemCode,
                        param4: 'string',
                        param5: 'string',
                        param6: 'string',
                        param7: 'string',
                        param8: 'string',
                        param9: 'string',
                        param10: 'string'
                    },
                    hmiDeviceRequest: {
                        hwId
                    }
                });
                const data = response?.data?.data || response?.data || response;
                const batches = Array.isArray(data) ? data : [];
                setBatchesByItem((prev) => ({ ...prev, [rowData.key]: batches }));
                fetchBarcodes(rowData, batches);
            } catch (fetchError) {
                console.error('Error fetching batches:', fetchError);
                setBatchesByItem((prev) => ({ ...prev, [rowData.key]: [] }));
                setBarcodesByItem((prev) => ({ ...prev, [rowData.key]: [] }));
            } finally {
                setBatchLoading((prev) => ({ ...prev, [rowData.key]: false }));
            }
        },
        [batchesByItem, fetchBarcodes, workOrder, operationName, hwId]
    );

    const buildItemData = React.useCallback(
        (item, index) => {
            const key = getItemKey(item, index);
            const itemName = typeof item?.item_name === 'string' ? item.item_name.trim() : item?.item_name;
            const description = typeof item?.description === 'string' ? item.description.trim() : item?.description;
            return {
                key,
                idx: item?.idx,
                itemCode: item?.item_code,
                itemName: itemName || description || '',
                requiredQty: item?.required_qty,
                stockUom: item?.stock_uom || '',
                status: item?.status,
                measuredWeight: weighedItems[key]
            };
        },
        [weighedItems]
    );

    const pickBarcode = React.useCallback((itemKey, lot, lotIndex, toggle = false) => {
        if (!itemKey || !lot) return;
        const lotKey = getLotKey(lot, lotIndex);
        setPickedBarcodesByItem((prev) => {
            const current = prev[itemKey] || {};
            if (toggle && current[lotKey]) {
                const updated = { ...current };
                delete updated[lotKey];
                return { ...prev, [itemKey]: updated };
            }
            return {
                ...prev,
                [itemKey]: {
                    ...current,
                    [lotKey]: current[lotKey] || { lot, bagType: null }
                }
            };
        });
        setSelectedBarcodes((prev) => ({ ...prev, [itemKey]: lot }));
    }, []);

    const unpickBarcode = React.useCallback((itemKey, lotKey) => {
        if (!itemKey || !lotKey) return;
        setPickedBarcodesByItem((prev) => {
            const current = prev[itemKey];
            if (!current || !current[lotKey]) return prev;
            const updated = { ...current };
            delete updated[lotKey];
            return { ...prev, [itemKey]: updated };
        });
    }, []);

    const setPickedBarcodeBagType = React.useCallback((itemKey, lotKey, bagType) => {
        if (!itemKey || !lotKey) return;
        setPickedBarcodesByItem((prev) => {
            const current = prev[itemKey] || {};
            const entry = current[lotKey];
            if (!entry) return prev;
            return {
                ...prev,
                [itemKey]: {
                    ...current,
                    [lotKey]: { ...entry, bagType }
                }
            };
        });
    }, []);

    const handleItemSelect = React.useCallback(
        (itemData) => {
            setSelectedItem((prev) => (prev?.key === itemData.key ? prev : itemData));
            setActiveTabIndex(0);
            fetchBatches(itemData);
        },
        [fetchBatches]
    );

    React.useEffect(() => {
        let keyBuffer = '';
        let timeoutId = null;

        const handleKeyDown = (e) => {
            // Ignore if typing inside input / textarea
            if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
                return;
            }

            if (e.key === 'Enter') {
                const query = keyBuffer.trim();
                keyBuffer = '';
                if (timeoutId) clearTimeout(timeoutId);

                if (query) {
                    toast.current?.show({
                        severity: 'info',
                        summary: 'Scanned / Typed Text',
                        detail: query,
                        life: 3000
                    });
                }

                if (query && selectedItem) {
                    const normalizedQuery = query.toLowerCase();
                    const itemBarcodes = barcodesByItem[selectedItem.key] || [];
                    const matchedLotIndex = itemBarcodes.findIndex((lot) => [lot?.barCode, lot?.qrCode, lot?.lotNo].some((val) => String(val || '').toLowerCase() === normalizedQuery));
                    if (matchedLotIndex !== -1) {
                        pickBarcode(selectedItem.key, itemBarcodes[matchedLotIndex], matchedLotIndex, false);
                        setActiveTabIndex(0);
                        return;
                    }
                }

                if (query && items.length > 0) {
                    const normalizedQuery = query.toLowerCase();
                    const foundIndex = items.findIndex((item) => {
                        const code = String(item?.item_code || '').toLowerCase();
                        return code === normalizedQuery;
                    });

                    if (foundIndex !== -1) {
                        const targetItem = items[foundIndex];
                        handleItemSelect(buildItemData(targetItem, foundIndex));
                    }
                }
            } else if (e.key.length === 1) {
                keyBuffer += e.key;
                if (timeoutId) clearTimeout(timeoutId);
                // Clear buffer after 1.5 seconds of inactivity to avoid stale buffer
                timeoutId = setTimeout(() => {
                    keyBuffer = '';
                }, 1500);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            if (timeoutId) clearTimeout(timeoutId);
        };
    }, [items, selectedItem, barcodesByItem, buildItemData, handleItemSelect, pickBarcode]);

    const getTileStyle = (isSelected) => {
        if (isSelected) {
            return { backgroundColor: '#eff6ff', borderColor: '#3b82f6', borderStyle: 'solid', boxShadow: '0 0 0 1px #3b82f6' };
        }

        return { backgroundColor: 'var(--surface-card)', borderColor: 'var(--surface-200)', borderStyle: 'dashed', boxShadow: 'none' };
    };

    const selectedItemBatches = selectedItem ? batchesByItem[selectedItem.key] : [];
    const isSelectedItemBatchLoading = selectedItem ? Boolean(batchLoading[selectedItem.key]) : false;
    const selectedBatch = selectedItem ? selectedBatches[selectedItem.key] : null;
    const batchCount = Array.isArray(selectedItemBatches) ? selectedItemBatches.length : 0;
    const weighingCount = selectedItem && weighedItems[selectedItem.key] !== undefined ? 1 : 0;
    const selectedItemBarcodes = selectedItem ? barcodesByItem[selectedItem.key] : [];
    const isSelectedItemBarcodeLoading = selectedItem ? Boolean(barcodeLoading[selectedItem.key]) : false;
    const selectedBarcode = selectedItem ? selectedBarcodes[selectedItem.key] : null;
    const barcodeCount = Array.isArray(selectedItemBarcodes) ? selectedItemBarcodes.length : 0;

    const renderTabHeader = (label, count) => (
        <React.Fragment>
            <span>{label}</span>
            <Badge
                value={count}
                severity="info"
                style={{
                    position: 'absolute',
                    top: '3px',
                    right: '4px',
                    fontSize: '0.55rem',
                    minWidth: '0.9rem',
                    height: '0.9rem',
                    lineHeight: '0.9rem',
                    padding: '0 0.2rem'
                }}
            />
        </React.Fragment>
    );

    const tabPanelPt = {
        headerAction: {
            style: {
                position: 'relative',
                overflow: 'visible',
                paddingRight: '1.5rem'
            }
        }
    };

    const handleScrollPointerDown = (e) => {
        if (e.pointerType === 'touch' || e.button !== 0) return;
        const container = scrollContainerRef.current;
        if (!container) return;
        dragStateRef.current = {
            active: true,
            startY: e.clientY,
            startScrollTop: container.scrollTop,
            didDrag: false
        };
    };

    const handleScrollPointerMove = (e) => {
        const drag = dragStateRef.current;
        if (!drag.active) return;
        const container = scrollContainerRef.current;
        if (!container) return;
        const deltaY = e.clientY - drag.startY;
        if (Math.abs(deltaY) > 6) {
            drag.didDrag = true;
        }
        if (drag.didDrag) {
            container.scrollTop = drag.startScrollTop - deltaY;
        }
    };

    const handleScrollPointerEnd = () => {
        dragStateRef.current.active = false;
    };

    const handleScrollClickCapture = (e) => {
        if (dragStateRef.current.didDrag) {
            e.stopPropagation();
            e.preventDefault();
            dragStateRef.current.didDrag = false;
        }
    };

    const endContent = (
        <React.Fragment>
            <Button label="Back" onClick={onBack} className="p-button-primary p-2 mr-1" />
            <Button label="Submit" onClick={() => onSelect(jobCard)} className="p-button-success p-2" disabled={!allItemsWeighed} />
        </React.Fragment>
    );

    return (
        <React.Fragment>
            <Toast ref={toast} />
            <header className="p-0 flex-shrink-0">
                <Toolbar start={<Brand />} end={endContent} style={{ backgroundImage: 'linear-gradient(to left, var(--blue-50), var(--blue-100))' }} />
            </header>
            <main className="flex-1 overflow-hidden" style={{ minHeight: 0 }}>
                <div
                    ref={scrollContainerRef}
                    className="h-full w-full overflow-y-auto"
                    style={{ touchAction: 'pan-y', userSelect: 'none', WebkitUserSelect: 'none' }}
                    onPointerDown={handleScrollPointerDown}
                    onPointerMove={handleScrollPointerMove}
                    onPointerUp={handleScrollPointerEnd}
                    onPointerCancel={handleScrollPointerEnd}
                    onPointerLeave={handleScrollPointerEnd}
                    onClickCapture={handleScrollClickCapture}
                >
                    <div className="surface-card py-2 px-3">
                        <h3 className="my-1">
                            {jobCardName} ({workOrder})
                        </h3>
                        {loading ? (
                            <p className="p-4">Loading work order items...</p>
                        ) : error ? (
                            <p className="p-4">{error}</p>
                        ) : items.length === 0 ? (
                            <p className="p-4">No work order items available.</p>
                        ) : (
                            <div className="grid p-2">
                                {items.map((item, index) => {
                                    const itemData = buildItemData(item, index);
                                    const { key } = itemData;
                                    const isSelected = selectedItem?.key === key;
                                    const isWeighed = itemData.measuredWeight !== undefined;
                                    const statusColor = getStatusColor(itemData.status, isWeighed);

                                    return (
                                        <div className="col-12 md:col-6 lg:col-4" key={key}>
                                            <div
                                                style={{ ...getTileStyle(isSelected), borderWidth: '3px', transition: 'all 0.15s ease' }}
                                                className="border-round-lg p-2 cursor-pointer h-full flex flex-column justify-content-between"
                                                onClick={() => handleItemSelect(itemData)}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                        e.preventDefault();
                                                        handleItemSelect(itemData);
                                                    }
                                                }}
                                                role="button"
                                                tabIndex={0}
                                            >
                                                <div>
                                                    <div className="flex align-items-center justify-content-between mb-1">
                                                        <div className="flex align-items-center gap-2">
                                                            <i className="pi pi-circle-fill" aria-label={itemData.status || (isWeighed ? 'Complete' : 'Pending')} style={{ color: statusColor, fontSize: '0.75rem' }}></i>
                                                            <span className="text-xs font-medium text-color-secondary uppercase">#{itemData.idx ?? index + 1}</span>
                                                        </div>
                                                        {isSelected && (
                                                            <span className="flex align-items-center gap-1 text-xs font-medium" style={{ color: '#3b82f6' }}>
                                                                <i className="pi pi-check-circle" />
                                                                SELECTED
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-lg font-bold mb-1">{itemData.itemCode || '-'}</div>
                                                    <div className="text-sm text-color-secondary mb-2">{itemData.itemName || '-'}</div>
                                                </div>
                                                <div className="flex align-items-center justify-content-between pt-1" style={{ borderTop: '1px solid var(--surface-200)' }}>
                                                    <div>
                                                        <div className="text-xs text-color-secondary uppercase">Required Qty</div>
                                                        <div className="font-semibold">
                                                            {formatQuantity(itemData.requiredQty)}
                                                            {itemData.stockUom ? ` ${itemData.stockUom}` : ''}
                                                        </div>
                                                    </div>
                                                    <div className="text-right">
                                                        <div className="text-xs text-color-secondary uppercase">Measured</div>
                                                        <div className="font-semibold">{itemData.measuredWeight !== undefined ? `${itemData.measuredWeight}${itemData.stockUom ? ` ${itemData.stockUom}` : ''}` : '-'}</div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            </main>
            <Sidebar
                visible={!!selectedItem}
                position="right"
                onHide={() => {
                    setSelectedItem(null);
                    setPortDrawerVisible(false);
                }}
                header={selectedItem ? `${selectedItem.itemName || selectedItem.itemCode} (${selectedItem.itemCode || '-'})` : ''}
                style={{ width: '80vw', maxWidth: '100vw' }}
            >
                <TabView activeIndex={activeTabIndex} onTabChange={(e) => setActiveTabIndex(e.index)}>
                    <TabPanel header={renderTabHeader('Batch', batchCount)} pt={tabPanelPt}>
                        {isSelectedItemBatchLoading ? (
                            <p className="p-2 m-0">Loading batches...</p>
                        ) : selectedItemBatches && selectedItemBatches.length > 0 ? (
                            <div className="flex flex-column p-2">
                                {selectedItemBatches.map((batch, batchIndex) => {
                                    const batchKey = batch?.batch_no ?? batch?.name ?? batchIndex;
                                    const batchCode = getBatchCode(batch);
                                    const isBatchSelected = selectedBatch && (selectedBatch?.batch_no ?? selectedBatch?.name) === (batch?.batch_no ?? batch?.name);
                                    const pickedMap = (selectedItem && pickedBarcodesByItem[selectedItem.key]) || {};
                                    const batchPickedEntries = Object.entries(pickedMap).filter(([, entry]) => {
                                        const lotNo = String(entry?.lot?.lotNo || '').trim();
                                        const lotBatchNo = String(entry?.lot?.batchNo || '').trim();
                                        return batchCode && (lotNo === batchCode || lotBatchNo === batchCode);
                                    });

                                    return (
                                        <React.Fragment key={batchKey}>
                                            <div className="grid align-items-start">
                                                <div className="col-12 md:col-5">
                                                    <div
                                                        style={{ ...getTileStyle(isBatchSelected), borderWidth: '3px', transition: 'all 0.15s ease' }}
                                                        className="border-round-lg p-3 cursor-pointer"
                                                        onClick={() => selectedItem && setSelectedBatches((prev) => ({ ...prev, [selectedItem.key]: batch }))}
                                                        onKeyDown={(e) => {
                                                            if ((e.key === 'Enter' || e.key === ' ') && selectedItem) {
                                                                e.preventDefault();
                                                                setSelectedBatches((prev) => ({ ...prev, [selectedItem.key]: batch }));
                                                            }
                                                        }}
                                                        role="button"
                                                        tabIndex={0}
                                                    >
                                                        <div className="text-xs font-medium text-color-secondary uppercase">Batch</div>
                                                        <div className="text-lg font-bold mb-2">{batch?.batch_no || '-'}</div>
                                                        <div className="text-xs text-color-secondary uppercase">Item Code</div>
                                                        <div className="font-semibold">{batch?.item_code || selectedItem?.itemCode || '-'}</div>
                                                    </div>
                                                </div>
                                                <div className="col-12 md:col-7">
                                                    {batchPickedEntries.length === 0 ? (
                                                        <div className="border-round-lg p-3 text-sm text-color-secondary" style={{ border: '2px dashed var(--surface-300)' }}>
                                                            No barcode picked. Pick from BarCodes tab or scan QR code.
                                                        </div>
                                                    ) : (
                                                        <div className="flex flex-column gap-2">
                                                            {batchPickedEntries.map(([lotKey, entry]) => {
                                                                const { lot, bagType } = entry;
                                                                const barcodeValue = lot?.barCode || lot?.qrCode || lot?.lotNo || '-';
                                                                const qtyValue = lot?.barCodeQty ?? lot?.qty ?? '-';

                                                                return (
                                                                    <div key={lotKey} style={{ ...getTileStyle(Boolean(bagType)), borderWidth: '2px', borderStyle: 'solid', transition: 'all 0.15s ease' }} className="border-round-lg p-2 flex align-items-center justify-content-between gap-2">
                                                                        <div>
                                                                            <div className="text-xs font-medium text-color-secondary uppercase">Barcode</div>
                                                                            <div className="font-bold mb-1">{barcodeValue}</div>
                                                                            <div className="text-xs font-medium text-color-secondary uppercase">Qty</div>
                                                                            <div className="font-semibold">{qtyValue}</div>
                                                                        </div>
                                                                        <div className="flex align-items-center gap-2">
                                                                            <Button label="Open Bag" size="small" outlined={bagType !== 'open'} severity={bagType === 'open' ? 'primary' : 'secondary'} onClick={() => selectedItem && setPickedBarcodeBagType(selectedItem.key, lotKey, 'open')} />
                                                                            <Button label="Full Bag" size="small" outlined={bagType !== 'full'} severity={bagType === 'full' ? 'primary' : 'secondary'} onClick={() => selectedItem && setPickedBarcodeBagType(selectedItem.key, lotKey, 'full')} />
                                                                            <Button icon="pi pi-times" rounded text severity="secondary" aria-label="Remove picked barcode" onClick={() => selectedItem && unpickBarcode(selectedItem.key, lotKey)} />
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                            {batchIndex < selectedItemBatches.length - 1 && <div className="my-3" style={{ borderTop: '2px solid var(--surface-300)' }} />}
                                        </React.Fragment>
                                    );
                                })}
                            </div>
                        ) : (
                            <p className="p-2 m-0">No batches found.</p>
                        )}
                    </TabPanel>
                    <TabPanel header={renderTabHeader('Weighing', weighingCount)} pt={tabPanelPt}>
                        <div className="flex flex-column gap-3 pt-2">
                            <div className="flex gap-3">
                                <div className="flex-1 text-center" style={{ border: '2px solid var(--surface-500)', borderRadius: '5px' }}>
                                    <h6 className="m-0 p-0" style={{ fontSize: '0.8rem', borderBottom: '2px solid var(--surface-500)' }}>
                                        Live
                                    </h6>
                                    <div className="p-text-bold" style={{ fontSize: '1.4rem', color: 'var(--primary-color)' }}>
                                        {live}
                                    </div>
                                </div>
                                <div className="flex-1 text-center" style={{ border: '2px solid var(--surface-500)', borderRadius: '5px' }}>
                                    <h6 className="m-0 p-0" style={{ fontSize: '0.8rem', borderBottom: '2px solid var(--surface-500)' }}>
                                        Stable
                                    </h6>
                                    <div className="p-text-bold" style={{ fontSize: '1.4rem', color: 'var(--primary-color)' }}>
                                        {stable}
                                    </div>
                                </div>
                            </div>
                            <div className="flex align-items-center justify-content-between" style={{ border: '2px solid var(--surface-500)', borderRadius: '5px', padding: '0.5rem' }}>
                                <span>Required Qty</span>
                                <span className="font-bold">
                                    {formatQuantity(selectedItem?.requiredQty)}
                                    {selectedItem?.stockUom ? ` ${selectedItem.stockUom}` : ''}
                                </span>
                            </div>
                            <div className="flex align-items-center justify-content-between" style={{ border: '2px solid var(--surface-500)', borderRadius: '5px', padding: '0.5rem' }}>
                                <span>Scale Status</span>
                                <div className="flex align-items-center gap-2">
                                    <span className="font-bold" style={{ color: portStatus === 'connected' ? 'var(--green-500)' : 'var(--red-500)' }}>
                                        {(portStatus || 'disconnected').toUpperCase()}
                                    </span>
                                    <Button
                                        label="Choose Port"
                                        className="p-button-outlined p-button-sm"
                                        onClick={() => {
                                            onRefreshPorts?.();
                                            setPortDrawerVisible(true);
                                        }}
                                    />
                                </div>
                            </div>
                            <Button label="Accept" onClick={handleAccept} disabled={!selectedItem || Number.isNaN(Number(stable)) || Number.isNaN(Number(selectedItem?.requiredQty)) || Math.abs(Number(stable) - Number(selectedItem.requiredQty)) > 0.01}></Button>
                        </div>
                    </TabPanel>
                    <TabPanel header={renderTabHeader('BarCodes', barcodeCount)} pt={tabPanelPt}>
                        <div className="flex flex-column gap-2 p-2">
                            {isSelectedItemBarcodeLoading ? (
                                <p className="m-0">Loading barcodes...</p>
                            ) : selectedItemBarcodes && selectedItemBarcodes.length > 0 ? (
                                <div className="grid">
                                    {selectedItemBarcodes.map((lot, lotIndex) => {
                                        const barcodeValue = lot?.barCode || lot?.qrCode || lot?.lotNo || '-';
                                        const lotKey = getLotKey(lot, lotIndex);
                                        const isBarcodePicked = Boolean(selectedItem && pickedBarcodesByItem[selectedItem.key]?.[lotKey]);
                                        const isBarcodeSelected = isBarcodePicked || (selectedBarcode && (selectedBarcode?.barCode || selectedBarcode?.qrCode || selectedBarcode?.lotNo) === (lot?.barCode || lot?.qrCode || lot?.lotNo) && (selectedBarcode?.batchNo || '') === (lot?.batchNo || ''));

                                        const barcodeStatusColor = getStatusColor(lot?.status, isBarcodeSelected);

                                        return (
                                            <div className="col-12" key={lotKey}>
                                                <div
                                                    style={{ ...getTileStyle(isBarcodeSelected), borderWidth: '3px', transition: 'all 0.15s ease' }}
                                                    className="border-round-lg p-2 cursor-pointer h-full flex flex-column justify-content-between"
                                                    onClick={() => selectedItem && pickBarcode(selectedItem.key, lot, lotIndex, true)}
                                                    onKeyDown={(e) => {
                                                        if ((e.key === 'Enter' || e.key === ' ') && selectedItem) {
                                                            e.preventDefault();
                                                            pickBarcode(selectedItem.key, lot, lotIndex, true);
                                                        }
                                                    }}
                                                    role="button"
                                                    tabIndex={0}
                                                >
                                                    <div>
                                                        <div className="flex align-items-center justify-content-between mb-1">
                                                            <div className="flex align-items-center gap-2">
                                                                <i className="pi pi-circle-fill" aria-label={lot?.status || (isBarcodeSelected ? 'Selected' : 'Pending')} style={{ color: barcodeStatusColor, fontSize: '0.75rem' }}></i>
                                                                <span className="text-xs font-medium text-color-secondary uppercase">Barcode</span>
                                                            </div>
                                                            {isBarcodeSelected && (
                                                                <span className="flex align-items-center gap-1 text-xs font-medium" style={{ color: '#3b82f6' }}>
                                                                    <i className="pi pi-check-circle" />
                                                                    SELECTED
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="text-lg font-bold mb-1">{barcodeValue}</div>
                                                        <div className="text-xs text-color-secondary uppercase">Batch No</div>
                                                        <div className="font-semibold mb-1">{lot?.batchNo || '-'}</div>
                                                    </div>
                                                    <div className="flex align-items-center justify-content-between pt-1" style={{ borderTop: '1px solid var(--surface-200)' }}>
                                                        <div>
                                                            <div className="text-xs text-color-secondary uppercase">Qty</div>
                                                            <div className="font-semibold">{lot?.barCodeQty ?? lot?.qty ?? '-'}</div>
                                                        </div>
                                                        <div className="text-right">
                                                            <div className="text-xs text-color-secondary uppercase">Bin / Loc</div>
                                                            <div className="font-semibold">{lot?.binCode || lot?.storageLoc || '-'}</div>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <p className="m-0 text-color-secondary">No barcodes found.</p>
                            )}
                        </div>
                    </TabPanel>
                </TabView>
            </Sidebar>
            <Sidebar
                visible={portDrawerVisible}
                position="right"
                onHide={() => setPortDrawerVisible(false)}
                header="Choose Port"
                icons={<Button icon="pi pi-refresh" rounded outlined aria-label="Refresh ports" className="mr-2" style={{ width: '2rem', height: '2rem' }} onClick={() => onRefreshPorts?.()} />}
                pt={{ closeButton: { style: { border: '1px solid var(--surface-400)', borderRadius: '50%' } } }}
                style={{ width: '50vw', maxWidth: '100vw' }}
            >
                <div className="flex flex-column gap-2 p-2">
                    {ports.length === 0 ? (
                        <p className="m-0 p-2 text-color-secondary">No ports available.</p>
                    ) : (
                        <div className="grid">
                            {ports.map((port) => {
                                const isPortSelected = selectedPort === port;
                                return (
                                    <div className="col-12" key={port}>
                                        <div
                                            style={{ ...getTileStyle(isPortSelected), borderWidth: '3px', transition: 'all 0.15s ease' }}
                                            className="border-round-lg p-3 cursor-pointer flex align-items-center justify-content-between font-bold"
                                            onClick={() => {
                                                onSelectPort?.(port);
                                                setPortDrawerVisible(false);
                                            }}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter' || e.key === ' ') {
                                                    e.preventDefault();
                                                    onSelectPort?.(port);
                                                    setPortDrawerVisible(false);
                                                }
                                            }}
                                            role="button"
                                            tabIndex={0}
                                        >
                                            <span>{port}</span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </Sidebar>
        </React.Fragment>
    );
}
