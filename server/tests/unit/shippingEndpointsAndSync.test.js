import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { adminShippingController } from '../../src/modules/shipping/controllers/adminShipping.controller.js';
import { logisticsService } from '../../src/modules/shipping/services/logistics.service.js';
import { OutboxWorker } from '../../src/modules/shipping/workers/outbox.worker.js';
import { shipmentRepository } from '../../src/modules/shipping/repositories/shipment.repository.js';
import { shippingSettingsRepository } from '../../src/modules/shipping/repositories/shippingSettings.repository.js';
import { ShippingProviderFactory } from '../../src/modules/shipping/providers/provider.factory.js';
import { ShiprocketProvider } from '../../src/modules/shipping/providers/shiprocket/shiprocket.provider.js';

describe('Shipping Endpoints & Tracking Sync Unit Tests', () => {
  it('checkRates handler successfully computes quotes and normalizes courier response', async () => {
    // Mock getSettings and provider to avoid DB/network hit in unit test
    const originalGetSettings = shippingSettingsRepository.getSettings;
    const originalGetProvider = ShippingProviderFactory.getProvider;
    shippingSettingsRepository.getSettings = async () => ({
      autoCreateShipment: false,
      defaultProviderCode: 'SHIPROCKET',
      courierSelectionStrategy: 'BALANCED',
      strategyWeights: { cost: 0.4, speed: 0.4, rating: 0.2 },
      allowedCouriers: ['all'],
      warehouseAddress: { pincode: '824101', name: 'Primary' },
      defaultPackageWeight: 0.5,
      defaultPackageDimensions: { length: 20, breadth: 15, height: 10 },
    });
    ShippingProviderFactory.getProvider = () => new ShiprocketProvider({ isMock: true });

    try {
      const req = {
        body: {
          destinationPincode: '110001',
          weight: 1.5,
          length: 20,
          breadth: 15,
          height: 10,
          declaredValue: 2500,
          isCod: false,
        },
      };

      let resultPayload = null;
      const res = {
        status: (code) => res,
        json: (payload) => {
          resultPayload = payload;
          return res;
        },
      };

      await adminShippingController.checkRates(req, res);

      assert.ok(resultPayload);
      assert.equal(resultPayload.success, true);
      assert.ok(resultPayload.data.metrics);
      assert.equal(resultPayload.data.metrics.weight, 1.5);
      assert.ok(Array.isArray(resultPayload.data.availableCouriers));
      assert.ok(resultPayload.data.availableCouriers.length > 0);

      // Verify normalized shape expected by frontend CourierRateOption
      const firstCourier = resultPayload.data.availableCouriers[0];
      assert.ok(firstCourier.courierId !== undefined);
      assert.ok(typeof firstCourier.courierName === 'string');
      assert.ok(typeof firstCourier.rate === 'number');
      assert.ok(typeof firstCourier.estimatedDays === 'number');
      assert.ok(typeof firstCourier.rating === 'number');
      assert.ok(typeof firstCourier.isCod === 'boolean');
      assert.ok(resultPayload.data.recommendedCourier !== undefined);
    } finally {
      shippingSettingsRepository.getSettings = originalGetSettings;
      ShippingProviderFactory.getProvider = originalGetProvider;
    }
  });

  it('syncAllActiveShipments iterates over active trackable shipments and syncs each', async () => {
    // Mock findActiveTrackable
    const originalFindActive = shipmentRepository.findActiveTrackable;
    const originalSyncTracking = logisticsService.syncTracking;

    let syncCalledCount = 0;
    shipmentRepository.findActiveTrackable = async () => [
      { id: 'shipment-1', status: 'IN_TRANSIT', awbCode: 'AWB1001', orderId: 'order-1' },
      { id: 'shipment-2', status: 'OUT_FOR_DELIVERY', awbCode: 'AWB1002', orderId: 'order-2' },
    ];

    logisticsService.syncTracking = async (id) => {
      syncCalledCount++;
      return { id, status: id === 'shipment-2' ? 'DELIVERED' : 'IN_TRANSIT' };
    };

    try {
      const summary = await logisticsService.syncAllActiveShipments();
      assert.equal(summary.totalChecked, 2);
      assert.equal(summary.updatedCount, 1);
      assert.equal(summary.errors.length, 0);
      assert.equal(syncCalledCount, 2);
    } finally {
      shipmentRepository.findActiveTrackable = originalFindActive;
      logisticsService.syncTracking = originalSyncTracking;
    }
  });

  it('OutboxWorker initializes tracking sync loop and supports graceful shutdown', async () => {
    const worker = new OutboxWorker({
      pollIntervalMs: 50,
      trackingSyncIntervalMs: 100,
    });

    assert.equal(worker.isRunning, false);
    assert.equal(worker.timer, null);
    assert.equal(worker.trackingTimer, null);

    worker.start();
    assert.equal(worker.isRunning, true);
    assert.ok(worker.timer !== null);
    assert.ok(worker.trackingTimer !== null);

    await worker.stop();
    assert.equal(worker.isRunning, false);
    assert.equal(worker.timer, null);
    assert.equal(worker.trackingTimer, null);
  });
});
