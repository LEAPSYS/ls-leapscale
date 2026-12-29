import React from 'react';
import PropTypes from 'prop-types';
import { Badge } from 'primereact/badge';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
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

const findMatchingLotEntry = (entriesMap, lot, lotKey) => {
    if (!entriesMap) return null;
    if (entriesMap[lotKey]) return entriesMap[lotKey];
    const barcode = String(lot?.barCode || lot?.qrCode || lot?.lotNo || '').trim();
    if (!barcode) return null;
    return (
        Object.values(entriesMap).find((entry) => {
            const entryBarcode = String(entry?.lot?.barCode || entry?.lot?.qrCode || entry?.lot?.lotNo || '').trim();
            return entryBarcode && entryBarcode === barcode;
        }) || null
    );
};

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
    const [draftPickedBarcodes, setDraftPickedBarcodes] = React.useState({});
    const [pendingOpenBag, setPendingOpenBag] = React.useState(null);
    const [activeTabIndex, setActiveTabIndex] = React.useState(0);
    const [weighingDrawerVisible, setWeighingDrawerVisible] = React.useState(false);
    const [portDropdownValue, setPortDropdownValue] = React.useState('');
    const [mockStable, setMockStable] = React.useState(null);
    const [savingDrawer, setSavingDrawer] = React.useState(false);
    const [submittingJobCard, setSubmittingJobCard] = React.useState(false);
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
                const loadedItems = Array.isArray(data) ? data : [];
                setItems(loadedItems);

                const restoredWeighed = {};
                const restoredPicked = {};

                loadedItems.forEach((item, index) => {
                    const itemKey = getItemKey(item, index);
                    const measuredQty = item?.measured_qty ?? item?.hmiDocDetail?.measuredQty;
                    if (measuredQty !== undefined && measuredQty !== null && measuredQty !== '') {
                        restoredWeighed[itemKey] = formatQuantity(measuredQty);
                    }

                    const savedLots = Array.isArray(item?.hmiLotDetails) ? item.hmiLotDetails : [];
                    if (savedLots.length > 0) {
                        const itemLotsMap = {};
                        savedLots.forEach((savedLot, lotIdx) => {
                            const normalizedLot = {
                                lotNo: savedLot?.lotNumber || savedLot?.batchNo || '',
                                batchNo: savedLot?.batchNo || savedLot?.lotNumber || '',
                                barCode: savedLot?.barCode || '',
                                barCodeQty: savedLot?.acceptedQty
                            };
                            const lotKey = getLotKey(normalizedLot, lotIdx);
                            itemLotsMap[lotKey] = {
                                lot: normalizedLot,
                                bagType: savedLot?.bagType || 'full',
                                weighedQty: Number(savedLot?.acceptedQty) || 0
                            };
                        });
                        restoredPicked[itemKey] = itemLotsMap;
                    }
                });

                setWeighedItems(restoredWeighed);
                setPickedBarcodesByItem(restoredPicked);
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
                itemDesc: description || '',
                requiredQty: item?.required_qty,
                stockUom: item?.stock_uom || '',
                status: item?.status,
                measuredWeight: weighedItems[key]
            };
        },
        [weighedItems]
    );

    const pickFullBag = React.useCallback(
        (itemKey, lot, lotIndex) => {
            if (!itemKey || !lot) return;
            const lotKey = getLotKey(lot, lotIndex);
            const fullQty = Number(lot?.barCodeQty ?? lot?.qty) || 0;
            let wasUnpicked = false;
            setDraftPickedBarcodes((prev) => {
                if (prev[lotKey]?.bagType === 'full') {
                    wasUnpicked = true;
                    const updated = { ...prev };
                    delete updated[lotKey];
                    return updated;
                }
                return {
                    ...prev,
                    [lotKey]: { lot, bagType: 'full', weighedQty: fullQty }
                };
            });
            setSelectedBarcodes((prev) => {
                if (wasUnpicked) {
                    const updated = { ...prev };
                    delete updated[itemKey];
                    return updated;
                }
                return { ...prev, [itemKey]: lotKey };
            });
            if (pendingOpenBag?.itemKey === itemKey && pendingOpenBag?.lotKey === lotKey) {
                setPendingOpenBag(null);
            }
        },
        [pendingOpenBag]
    );

    const selectOpenBagForWeighing = React.useCallback(
        (itemKey, lot, lotIndex) => {
            if (!itemKey || !lot) return;
            const lotKey = getLotKey(lot, lotIndex);
            setSelectedBarcodes((prev) => ({ ...prev, [itemKey]: lotKey }));
            setPendingOpenBag({ itemKey, lotKey, lot });
            setMockStable(null);
            onRefreshPorts?.();
            setWeighingDrawerVisible(true);
        },
        [onRefreshPorts]
    );

    const unpickBarcode = React.useCallback((_itemKey, lotKey) => {
        if (!lotKey) return;
        setDraftPickedBarcodes((prev) => {
            if (!prev[lotKey]) return prev;
            const updated = { ...prev };
            delete updated[lotKey];
            return updated;
        });
    }, []);

    const toggleBarcodeSelection = React.useCallback(
        (itemKey, lot, lotKey, isCurrentlySelected) => {
            if (!itemKey || !lotKey) return;
            if (isCurrentlySelected) {
                setSelectedBarcodes((prev) => {
                    if (prev[itemKey] !== lotKey) return prev;
                    const updated = { ...prev };
                    delete updated[itemKey];
                    return updated;
                });
                const barcode = String(lot?.barCode || lot?.qrCode || lot?.lotNo || '').trim();
                setDraftPickedBarcodes((prev) => {
                    const updated = { ...prev };
                    let changed = false;
                    if (updated[lotKey]) {
                        delete updated[lotKey];
                        changed = true;
                    } else if (barcode) {
                        for (const [k, entry] of Object.entries(updated)) {
                            const entryBarcode = String(entry?.lot?.barCode || entry?.lot?.qrCode || entry?.lot?.lotNo || '').trim();
                            if (entryBarcode && entryBarcode === barcode) {
                                delete updated[k];
                                changed = true;
                            }
                        }
                    }
                    return changed ? updated : prev;
                });
                if (pendingOpenBag?.itemKey === itemKey && pendingOpenBag?.lotKey === lotKey) {
                    setPendingOpenBag(null);
                }
                return;
            }
            setSelectedBarcodes((prev) => ({ ...prev, [itemKey]: lotKey }));
        },
        [pendingOpenBag]
    );

    const handleItemSelect = React.useCallback(
        (itemData) => {
            setSelectedItem((prev) => (prev?.key === itemData.key ? prev : itemData));
            setDraftPickedBarcodes(pickedBarcodesByItem[itemData.key] || {});
            setSelectedBarcodes((prev) => {
                const updated = { ...prev };
                delete updated[itemData.key];
                return updated;
            });
            setPendingOpenBag(null);
            setWeighingDrawerVisible(false);
            setActiveTabIndex(0);
            fetchBatches(itemData);
        },
        [fetchBatches, pickedBarcodesByItem]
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
                        const matchedLot = itemBarcodes[matchedLotIndex];
                        setSelectedBarcodes((prev) => ({ ...prev, [selectedItem.key]: getLotKey(matchedLot, matchedLotIndex) }));
                        setActiveTabIndex(1);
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
    }, [items, selectedItem, barcodesByItem, buildItemData, handleItemSelect]);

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
    const selectedItemBarcodes = selectedItem ? barcodesByItem[selectedItem.key] : [];
    const isSelectedItemBarcodeLoading = selectedItem ? Boolean(barcodeLoading[selectedItem.key]) : false;
    const selectedBarcode = selectedItem ? selectedBarcodes[selectedItem.key] : null;
    const barcodeCount = Array.isArray(selectedItemBarcodes) ? selectedItemBarcodes.length : 0;
    const totalMeasuredWeight = Object.values(draftPickedBarcodes).reduce((sum, entry) => {
        if (entry.bagType === 'full') {
            return sum + (Number(entry.lot?.barCodeQty ?? entry.lot?.qty) || 0);
        }
        if (entry.bagType === 'open') {
            return sum + (Number(entry.weighedQty) || 0);
        }
        return sum;
    }, 0);
    const requiredWeight = Number(selectedItem?.requiredQty) || 0;
    const remainingWeight = Math.max(0, requiredWeight - totalMeasuredWeight);
    const excessWeight = Math.max(0, totalMeasuredWeight - requiredWeight);
    const greenPercent = excessWeight > 0 ? (requiredWeight > 0 ? (requiredWeight / totalMeasuredWeight) * 100 : 0) : requiredWeight > 0 ? Math.min(100, (totalMeasuredWeight / requiredWeight) * 100) : 0;
    const redPercent = excessWeight > 0 ? (requiredWeight > 0 ? (excessWeight / totalMeasuredWeight) * 100 : 100) : 0;
    const activeOpenBag = pendingOpenBag && selectedItem && pendingOpenBag.itemKey === selectedItem.key ? pendingOpenBag : null;
    const weighingTargetQty = activeOpenBag ? remainingWeight : Number(selectedItem?.requiredQty);
    const effectiveStable = mockStable !== null ? mockStable : stable;

    const handleAcceptWeighing = () => {
        if (!selectedItem) return;
        const stableNum = Number(effectiveStable);
        if (Number.isNaN(stableNum)) return;

        if (activeOpenBag) {
            setDraftPickedBarcodes((prev) => ({
                ...prev,
                [activeOpenBag.lotKey]: {
                    lot: activeOpenBag.lot,
                    bagType: 'open',
                    weighedQty: stableNum
                }
            }));
            setPendingOpenBag(null);
            setMockStable(null);
            setWeighingDrawerVisible(false);
            return;
        }

        handleAccept();
        setMockStable(null);
        setWeighingDrawerVisible(false);
    };

    const canSaveDrawer = Boolean(selectedItem) && requiredWeight > 0 && Math.abs(totalMeasuredWeight - requiredWeight) <= 0.01;

    const handleSaveDrawer = async () => {
        if (!canSaveDrawer || savingDrawer) return;
        const measuredFormatted = totalMeasuredWeight.toFixed(3);
        const pickedBarcodes = Object.values(draftPickedBarcodes).map((entry) => {
            const lot = entry?.lot || {};
            const acceptedQty = entry?.bagType === 'full' ? Number(lot?.barCodeQty ?? lot?.qty) || 0 : Number(entry?.weighedQty) || 0;
            return {
                batchNo: lot?.batchNo || lot?.lotNo || '',
                lotNumber: lot?.lotNo || lot?.batchNo || '',
                barCode: lot?.barCode || lot?.qrCode || lot?.lotNo || '',
                acceptedQty: acceptedQty.toFixed(3),
                bagType: entry?.bagType || ''
            };
        });

        try {
            setSavingDrawer(true);
            await apiService.saveHmiDocDetail({
                workOrder: workOrder !== '-' ? workOrder : '',
                idx: selectedItem.idx !== undefined && selectedItem.idx !== null ? String(selectedItem.idx) : '',
                itemCode: selectedItem.itemCode || '',
                itemName: selectedItem.itemName || '',
                itemDesc: selectedItem.itemDesc || '',
                bomNo: typeof jobCard === 'object' ? jobCard?.bom_no || '' : '',
                requiredQty: requiredWeight.toFixed(3),
                measuredQty: measuredFormatted,
                operation: operationName,
                lineStatus: 1,
                itemUom: selectedItem.stockUom || '',
                pickedBarcodes
            });

            setPickedBarcodesByItem((prev) => ({ ...prev, [selectedItem.key]: draftPickedBarcodes }));
            setWeighedItems((prev) => ({ ...prev, [selectedItem.key]: measuredFormatted }));
            setSelectedItem(null);
            setDraftPickedBarcodes({});
            setWeighingDrawerVisible(false);
            setPendingOpenBag(null);
        } catch (saveError) {
            console.error('Error saving HmiDocDetail:', saveError);
            toast.current?.show({
                severity: 'error',
                summary: 'Save Failed',
                detail: saveError?.response?.data?.message || 'Unable to save item details.',
                life: 4000
            });
        } finally {
            setSavingDrawer(false);
        }
    };

    const handleClearDrawer = () => {
        if (!selectedItem) return;
        setDraftPickedBarcodes({});
        setPendingOpenBag(null);
        setSelectedBarcodes((prev) => {
            const updated = { ...prev };
            delete updated[selectedItem.key];
            return updated;
        });
    };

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

    const handleSubmitJobCard = async () => {
        if (!allItemsWeighed || submittingJobCard) return;
        try {
            setSubmittingJobCard(true);
            const forQuantity = typeof jobCard === 'object' && jobCard?.for_quantity !== undefined && jobCard?.for_quantity !== null ? String(jobCard.for_quantity) : '';
            await apiService.submitJobCard({
                jobCard: jobCardName,
                operation: operationName,
                forQuantity
            });
            onSelect(jobCard);
        } catch (submitError) {
            console.error('Error submitting job card:', submitError);
            toast.current?.show({
                severity: 'error',
                summary: 'Submit Failed',
                detail: submitError?.response?.data?.message || 'Unable to complete and submit Job Card.',
                life: 4000
            });
        } finally {
            setSubmittingJobCard(false);
        }
    };

    const endContent = (
        <React.Fragment>
            <Button label="Back" onClick={onBack} className="p-button-primary p-2 mr-1" />
            <Button label="Complete & Submit" onClick={handleSubmitJobCard} loading={submittingJobCard} className="p-button-success p-2" disabled={!allItemsWeighed || submittingJobCard} />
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
                    if (selectedItem) {
                        setSelectedBarcodes((prev) => {
                            const updated = { ...prev };
                            delete updated[selectedItem.key];
                            return updated;
                        });
                    }
                    setSelectedItem(null);
                    setDraftPickedBarcodes({});
                    setWeighingDrawerVisible(false);
                    setPendingOpenBag(null);
                }}
                header={selectedItem ? `${selectedItem.itemName || selectedItem.itemCode} (${selectedItem.itemCode || '-'})` : ''}
                icons={
                    <div className="flex align-items-center gap-2 mr-2">
                        <div
                            title={`Measured: ${formatQuantity(totalMeasuredWeight)} / Required: ${formatQuantity(requiredWeight)}${excessWeight > 0 ? ` (Excess: +${formatQuantity(excessWeight)})` : ''}`}
                            style={{
                                position: 'relative',
                                width: '180px',
                                height: '2rem',
                                backgroundColor: 'var(--surface-300)',
                                borderRadius: '999px',
                                overflow: 'hidden',
                                display: 'flex',
                                alignItems: 'center',
                                border: '1px solid var(--surface-400)'
                            }}
                        >
                            <div style={{ width: `${greenPercent}%`, height: '100%', backgroundColor: 'var(--green-500)', transition: 'width 0.25s ease' }} />
                            {redPercent > 0 && <div style={{ width: `${redPercent}%`, height: '100%', backgroundColor: 'var(--red-500)', transition: 'width 0.25s ease' }} />}
                            <span
                                className="text-xs font-bold"
                                style={{
                                    position: 'absolute',
                                    inset: 0,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    color: 'var(--text-color)',
                                    textShadow: '0 0 2px rgba(255,255,255,0.85)',
                                    pointerEvents: 'none'
                                }}
                            >
                                {formatQuantity(totalMeasuredWeight)} / {formatQuantity(requiredWeight)}
                                {selectedItem?.stockUom ? ` ${selectedItem.stockUom}` : ''}
                            </span>
                        </div>
                        <Button label="Save" icon="pi pi-check" severity="success" rounded size="small" onClick={handleSaveDrawer} loading={savingDrawer} disabled={!canSaveDrawer || savingDrawer} />
                        <Button icon="pi pi-undo" rounded outlined severity="secondary" size="small" aria-label="Clear" onClick={handleClearDrawer} disabled={!selectedItem || (Object.keys(draftPickedBarcodes).length === 0 && !activeOpenBag)} />
                    </div>
                }
                pt={{ closeButton: { style: { backgroundColor: 'var(--red-500)', color: '#ffffff', border: '1px solid var(--red-500)', borderRadius: '50%' } } }}
                style={{ width: '80vw', maxWidth: '100vw' }}
            >
                <TabView activeIndex={activeTabIndex} onTabChange={(e) => setActiveTabIndex(e.index)}>
                    <TabPanel header={renderTabHeader('Issued Batch', batchCount)} pt={tabPanelPt}>
                        {isSelectedItemBatchLoading ? (
                            <p className="p-2 m-0">Loading batches...</p>
                        ) : selectedItemBatches && selectedItemBatches.length > 0 ? (
                            <div className="flex flex-column p-2">
                                {selectedItemBatches.map((batch, batchIndex) => {
                                    const batchKey = batch?.batch_no ?? batch?.name ?? batchIndex;
                                    const batchCode = getBatchCode(batch);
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
                                                    <div style={{ ...getTileStyle(false), borderWidth: '3px' }} className="border-round-lg p-3">
                                                        <div className="text-xs font-medium text-color-secondary uppercase">Batch</div>
                                                        <div className="text-lg font-bold mb-2">{batch?.batch_no || '-'}</div>
                                                        <div className="text-xs text-color-secondary uppercase">Item Code</div>
                                                        <div className="font-semibold">{batch?.item_code || selectedItem?.itemCode || '-'}</div>
                                                    </div>
                                                </div>
                                                <div className="col-12 md:col-7">
                                                    {batchPickedEntries.length === 0 ? (
                                                        <div className="border-round-lg p-3 text-sm text-color-secondary" style={{ border: '2px dashed var(--surface-300)' }}>
                                                            Nothing picked. Pick from RM BarCodes tab manually or via QR scanner.
                                                        </div>
                                                    ) : (
                                                        <div className="flex flex-column gap-2">
                                                            {batchPickedEntries.map(([lotKey, entry]) => {
                                                                const { lot, bagType, weighedQty } = entry;
                                                                const barcodeValue = lot?.barCode || lot?.qrCode || lot?.lotNo || '-';
                                                                const displayQty = bagType === 'open' ? `${formatQuantity(weighedQty)}${selectedItem?.stockUom ? ` ${selectedItem.stockUom}` : ''}` : (lot?.barCodeQty ?? lot?.qty ?? '-');

                                                                return (
                                                                    <div key={lotKey} style={{ ...getTileStyle(true), borderWidth: '2px', borderStyle: 'solid', transition: 'all 0.15s ease' }} className="border-round-lg p-2 flex align-items-center justify-content-between gap-2">
                                                                        <div>
                                                                            <div className="text-xs font-medium text-color-secondary uppercase">Barcode</div>
                                                                            <div className="font-bold mb-1">{barcodeValue}</div>
                                                                            <div className="text-xs font-medium text-color-secondary uppercase">Qty</div>
                                                                            <div className="font-semibold">{displayQty}</div>
                                                                        </div>
                                                                        <div className="flex align-items-center gap-2">
                                                                            <Badge value={bagType === 'full' ? 'FULL BAG' : 'OPEN BAG'} severity={bagType === 'full' ? 'success' : 'info'} />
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
                    <TabPanel header={renderTabHeader('RM BarCodes', barcodeCount)} pt={tabPanelPt}>
                        <div className="flex flex-column gap-2 p-2">
                            {isSelectedItemBarcodeLoading ? (
                                <p className="m-0">Loading barcodes...</p>
                            ) : selectedItemBarcodes && selectedItemBarcodes.length > 0 ? (
                                <div className="grid">
                                    {selectedItemBarcodes.map((lot, lotIndex) => {
                                        const barcodeValue = lot?.barCode || lot?.qrCode || lot?.lotNo || '-';
                                        const lotKey = getLotKey(lot, lotIndex);
                                        const pickedEntry = selectedItem ? findMatchingLotEntry(draftPickedBarcodes, lot, lotKey) : null;
                                        const savedEntry = selectedItem ? findMatchingLotEntry(pickedBarcodesByItem[selectedItem.key], lot, lotKey) : null;
                                        const isPendingOpen = Boolean(activeOpenBag && activeOpenBag.lotKey === lotKey);
                                        const isBarcodeSelected = Boolean(pickedEntry) || isPendingOpen || selectedBarcode === lotKey;

                                        const barcodeStatusColor = getStatusColor(lot?.status, Boolean(savedEntry));

                                        return (
                                            <div className="col-12" key={lotKey}>
                                                <div
                                                    style={{ ...getTileStyle(isBarcodeSelected), borderWidth: '3px', transition: 'all 0.15s ease' }}
                                                    className="border-round-lg p-2 cursor-pointer h-full flex flex-column justify-content-between"
                                                    onClick={() => selectedItem && toggleBarcodeSelection(selectedItem.key, lot, lotKey, isBarcodeSelected)}
                                                    onKeyDown={(e) => {
                                                        if ((e.key === 'Enter' || e.key === ' ') && selectedItem) {
                                                            e.preventDefault();
                                                            toggleBarcodeSelection(selectedItem.key, lot, lotKey, isBarcodeSelected);
                                                        }
                                                    }}
                                                    role="button"
                                                    tabIndex={0}
                                                >
                                                    <div>
                                                        <div className="flex align-items-center gap-2 mb-1">
                                                            <i className="pi pi-circle-fill" aria-label={lot?.status || (savedEntry ? 'Saved' : pickedEntry ? 'Picked' : 'Pending')} style={{ color: barcodeStatusColor, fontSize: '0.75rem' }}></i>
                                                            <span className="text-xs font-medium text-color-secondary uppercase">Barcode</span>
                                                        </div>
                                                        <div className="text-lg font-bold mb-1">{barcodeValue}</div>
                                                    </div>
                                                    <div className="flex align-items-center justify-content-between gap-2 pt-2" style={{ borderTop: '1px solid var(--surface-200)' }}>
                                                        <div>
                                                            <div className="text-xs text-color-secondary uppercase">Qty</div>
                                                            <div className="font-semibold">{lot?.barCodeQty ?? lot?.qty ?? '-'}</div>
                                                        </div>
                                                        <div className="flex align-items-center gap-2">
                                                            <Button
                                                                size="small"
                                                                outlined={pickedEntry?.bagType !== 'full'}
                                                                severity={pickedEntry?.bagType === 'full' ? 'success' : 'secondary'}
                                                                className="flex align-items-center justify-content-center gap-2 px-2 py-1"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    selectedItem && pickFullBag(selectedItem.key, lot, lotIndex);
                                                                }}
                                                            >
                                                                <svg width="36" height="36" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                                                                    <path d="M12 4l2 3h4l2-3-2.2 1.2L16 3.5l-1.8 1.7L12 4z" fill="#b07342" stroke="#6b3e1b" strokeWidth="1.5" strokeLinejoin="round" />
                                                                    <path d="M12 7h8l4.5 8.5C25.6 18 25 26 19.5 27.5h-7C7 26 6.4 18 7.5 15.5L12 7z" fill="#c68b59" stroke="#6b3e1b" strokeWidth="1.6" strokeLinejoin="round" />
                                                                    <path d="M11 8.5h10" stroke="#5c3415" strokeWidth="2.2" strokeLinecap="round" />
                                                                    <path d="M10.5 16.5c1.5 2 3.5 3 5.5 3s4-1 5.5-3" stroke="#8d5524" strokeWidth="1.3" strokeLinecap="round" />
                                                                </svg>
                                                                <span className="text-xs font-semibold">Full Bag</span>
                                                            </Button>
                                                            <Button
                                                                size="small"
                                                                outlined={pickedEntry?.bagType !== 'open' && !isPendingOpen}
                                                                severity={pickedEntry?.bagType === 'open' || isPendingOpen ? 'info' : 'secondary'}
                                                                className="flex align-items-center justify-content-center gap-2 px-2 py-1"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    selectedItem && selectOpenBagForWeighing(selectedItem.key, lot, lotIndex);
                                                                }}
                                                            >
                                                                <svg width="36" height="36" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                                                                    <ellipse cx="16" cy="8" rx="8.5" ry="3" fill="#e6c29f" stroke="#6b3e1b" strokeWidth="1.6" />
                                                                    <path d="M7.5 8l-1.5 3.5 2.5 1.5L7 17c-1 4 1.5 9.5 6 10.5h6c4.5-1 7-6.5 6-10.5l-1.5-4 2.5-1.5L24.5 8c-2 2-5 3-8.5 3s-6.5-1-8.5-3z" fill="#c68b59" stroke="#6b3e1b" strokeWidth="1.6" strokeLinejoin="round" />
                                                                    <path d="M10.5 18.5c1.8 1.5 3.6 2.2 5.5 2.2s3.7-.7 5.5-2.2" stroke="#8d5524" strokeWidth="1.3" strokeLinecap="round" />
                                                                </svg>
                                                                <span className="text-xs font-semibold">Open Bag</span>
                                                            </Button>
                                                        </div>
                                                        <div className="text-right">
                                                            <div className="text-xs text-color-secondary uppercase">Taken Qty</div>
                                                            <div className="font-semibold">{pickedEntry ? `${formatQuantity(pickedEntry.bagType === 'full' ? Number(lot?.barCodeQty ?? lot?.qty) || 0 : pickedEntry.weighedQty)}${selectedItem?.stockUom ? ` ${selectedItem.stockUom}` : ''}` : '-'}</div>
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
                visible={weighingDrawerVisible}
                position="right"
                onHide={() => {
                    setWeighingDrawerVisible(false);
                    setPendingOpenBag(null);
                    setMockStable(null);
                }}
                header="Weighing"
                pt={{ closeButton: { style: { backgroundColor: 'var(--red-500)', color: '#ffffff', border: '1px solid var(--red-500)', borderRadius: '50%' } } }}
                style={{ width: '50vw', maxWidth: '100vw' }}
            >
                <div className="flex flex-column gap-3 pt-2">
                    {activeOpenBag && (
                        <div className="flex align-items-center justify-content-between border-round p-2" style={{ backgroundColor: '#eff6ff', border: '2px solid #3b82f6' }}>
                            <div>
                                <div className="text-xs text-color-secondary uppercase">Weighing Open Bag Barcode</div>
                                <div className="font-bold">{activeOpenBag.lot?.barCode || activeOpenBag.lot?.qrCode || activeOpenBag.lot?.lotNo || '-'}</div>
                            </div>
                            <div className="text-right">
                                <div className="text-xs text-color-secondary uppercase">Remaining Qty</div>
                                <div className="font-bold">
                                    {formatQuantity(remainingWeight)}
                                    {selectedItem?.stockUom ? ` ${selectedItem.stockUom}` : ''}
                                </div>
                            </div>
                        </div>
                    )}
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
                                {effectiveStable}
                            </div>
                        </div>
                    </div>
                    <div className="flex align-items-center justify-content-between" style={{ border: '2px solid var(--surface-500)', borderRadius: '5px', padding: '0.5rem' }}>
                        <span>{activeOpenBag ? 'Remaining Qty' : 'Required Qty'}</span>
                        <span className="font-bold">
                            {formatQuantity(weighingTargetQty)}
                            {selectedItem?.stockUom ? ` ${selectedItem.stockUom}` : ''}
                        </span>
                    </div>
                    <div className="flex flex-column gap-2" style={{ border: '2px solid var(--surface-500)', borderRadius: '5px', padding: '0.5rem' }}>
                        <div className="flex align-items-center justify-content-between">
                            <span>Scale Status</span>
                            <span className="font-bold" style={{ color: portStatus === 'connected' ? 'var(--green-500)' : 'var(--red-500)' }}>
                                {(portStatus || 'disconnected').toUpperCase()}
                            </span>
                        </div>
                        <div className="flex align-items-center gap-2">
                            <Dropdown value={portDropdownValue || selectedPort || null} options={ports.map((port) => ({ label: port, value: port }))} onChange={(e) => setPortDropdownValue(e.value)} placeholder="Select Port" className="flex-1" />
                            <Button icon="pi pi-refresh" rounded outlined aria-label="Refresh ports" onClick={() => onRefreshPorts?.()} />
                            <Button label="Connect" size="small" disabled={!(portDropdownValue || selectedPort)} onClick={() => onSelectPort?.(portDropdownValue || selectedPort)} />
                        </div>
                    </div>
                    <Button label="Accept" onClick={handleAcceptWeighing} disabled={!selectedItem || Number.isNaN(Number(effectiveStable)) || Number.isNaN(weighingTargetQty) || Math.abs(Number(effectiveStable) - weighingTargetQty) > 0.01}></Button>
                    {/* Demo/testing helper — remove later */}
                    <Button label="Mock Accept" severity="secondary" outlined onClick={() => setMockStable(Number.isFinite(weighingTargetQty) ? weighingTargetQty.toFixed(3) : '0.000')} disabled={!selectedItem || Number.isNaN(weighingTargetQty)} />
                </div>
            </Sidebar>
        </React.Fragment>
    );
}
