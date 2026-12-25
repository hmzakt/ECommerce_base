import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ShiprocketProvider, mapShiprocketStatus } from '../../src/modules/shipping/providers/shiprocket/shiprocket.provider.js';
import { ShiprocketClient } from '../../src/modules/shipping/providers/shiprocket/shiprocket.client.js';
import { ShiprocketMock } from '../../src/modules/shipping/providers/shiprocket/shiprocket.mock.js';
import {
  NormalizedCourierRate,
  NormalizedShipmentResult,
  NormalizedAwbResult,
  NormalizedLabelResult,
  NormalizedPickupResult,
  NormalizedTrackingResult,
} from '../../src/modules/shipping/providers/models/normalizedModels.js';

describe('Shiprocket Provider & Models Unit Tests', () => {
  it('Normalized models instantiate with typed fields and defaults', () => {
    const rate = new NormalizedCourierRate({
      courierCompanyId: 10,
      courierName: 'Delhivery Surface',
      rate: '65.50',
      estimatedDeliveryDays: '3',
      rating: '4.5',
      isCodAvailable: 1,
    });

    assert.equal(typeof rate.rate, 'number');
    assert.equal(rate.rate, 65.5);
    assert.equal(rate.estimatedDeliveryDays, 3);
    assert.equal(rate.rating, 4.5);
    assert.equal(rate.isCodAvailable, true);
  });

  it('ShiprocketMock returns serviceable couriers for valid Indian PIN codes', async () => {
    const mock = new ShiprocketMock();
    const result = await mock.checkServiceability({
      pickupPincode: '122015',
      deliveryPincode: '560001',
      weight: 0.8,
      cod: false,
    });

    assert.equal(result.serviceable, true);
    assert.ok(result.availableCourierCount > 0);
    assert.ok(result.couriers.every((c) => c instanceof NormalizedCourierRate));
    assert.ok(result.couriers.every((c) => c.rate > 0));
  });

  it('ShiprocketMock filters out non-COD couriers when cod=true', async () => {
    const mock = new ShiprocketMock();
    const result = await mock.checkServiceability({
      pickupPincode: '122015',
      deliveryPincode: '560001',
      weight: 0.5,
      cod: true,
    });

    assert.ok(result.couriers.every((c) => c.isCodAvailable === true));
  });

  it('ShiprocketMock marks invalid pincodes (e.g. starting with 000) as unserviceable', async () => {
    const mock = new ShiprocketMock();
    const result = await mock.checkServiceability({
      pickupPincode: '122015',
      deliveryPincode: '000111',
      weight: 0.5,
    });

    assert.equal(result.serviceable, false);
    assert.equal(result.couriers.length, 0);
  });

  it('ShiprocketProvider in mock mode creates normalized shipment result', async () => {
    const provider = new ShiprocketProvider({ isMock: true });

    const shipmentResult = await provider.createShipment({
      order: { id: 'test-order-uuid', orderNumber: 'ORD-20261102-TEST' },
      shippingAddress: { fullName: 'Priya Sharma', streetAddress: '123 MG Road', postalCode: '560001' },
      items: [{ productName: 'Ceramic Vase', productSku: 'CV-01', quantity: 1, unitPrice: 850 }],
      packageDetails: { weight: 0.5, length: 15, breadth: 10, height: 10 },
      isCod: false,
      courierCompanyId: 101,
    });

    assert.ok(shipmentResult instanceof NormalizedShipmentResult);
    assert.ok(shipmentResult.providerShipmentId.includes('MOCK-SR-SHIP'));
    assert.equal(shipmentResult.status, 'SHIPMENT_CREATED');
    assert.equal(shipmentResult.courierCompanyId, 101);
  });

  it('ShiprocketProvider generates AWB with tracking URL', async () => {
    const provider = new ShiprocketProvider({ isMock: true });

    const awbResult = await provider.generateAwb({
      providerShipmentId: 'MOCK-SR-SHIP-123456',
      courierCompanyId: 101,
    });

    assert.ok(awbResult instanceof NormalizedAwbResult);
    assert.ok(awbResult.awbCode.length > 5);
    assert.match(awbResult.trackingUrl, /https:\/\/shiprocket\.co\/tracking\//);
  });

  it('ShiprocketProvider generates shipping labels with manifest and invoice URLs', async () => {
    const provider = new ShiprocketProvider({ isMock: true });

    const labelResult = await provider.generateShippingLabel({
      providerShipmentId: 'MOCK-SR-SHIP-123456',
      awbCode: 'BLUEDART998877',
    });

    assert.ok(labelResult instanceof NormalizedLabelResult);
    assert.match(labelResult.labelUrl, /\.pdf$/);
    assert.match(labelResult.invoiceUrl, /\.pdf$/);
  });

  it('ShiprocketProvider schedules pickup and returns pickup token', async () => {
    const provider = new ShiprocketProvider({ isMock: true });

    const pickupResult = await provider.requestPickup({
      providerShipmentId: 'MOCK-SR-SHIP-123456',
    });

    assert.ok(pickupResult instanceof NormalizedPickupResult);
    assert.match(pickupResult.pickupToken, /^PK-/);
    assert.equal(pickupResult.status, 'PICKUP_SCHEDULED');
  });

  it('ShiprocketProvider returns complete tracking history with ordered events', async () => {
    const provider = new ShiprocketProvider({ isMock: true });

    const trackingResult = await provider.trackShipment({
      awbCode: 'BLUEDART998877',
    });

    assert.ok(trackingResult instanceof NormalizedTrackingResult);
    assert.equal(trackingResult.awbCode, 'BLUEDART998877');
    assert.equal(trackingResult.currentStatus, 'IN_TRANSIT');
    assert.ok(trackingResult.events.length >= 3);
    assert.ok(trackingResult.events[0].description);
  });

  it('ShiprocketProvider cancels active shipment gracefully', async () => {
    const provider = new ShiprocketProvider({ isMock: true });

    const cancelResult = await provider.cancelShipment({
      providerOrderId: 'MOCK-SR-ORD-123456',
    });

    assert.equal(cancelResult.success, true);
    assert.match(cancelResult.message, /successfully cancelled/);
  });

  it('mapShiprocketStatus maps numeric codes and text statuses to internal ShipmentStatus enum', () => {
    assert.equal(mapShiprocketStatus(1, 'AWB Assigned'), 'AWB_ASSIGNED');
    assert.equal(mapShiprocketStatus(3, 'Pickup Scheduled'), 'PICKUP_REQUESTED');
    assert.equal(mapShiprocketStatus(42, 'Picked Up'), 'PICKED_UP');
    assert.equal(mapShiprocketStatus(18, 'In Transit'), 'IN_TRANSIT');
    assert.equal(mapShiprocketStatus(17, 'Out For Delivery'), 'OUT_FOR_DELIVERY');
    assert.equal(mapShiprocketStatus(7, 'Delivered'), 'DELIVERED');
    assert.equal(mapShiprocketStatus(8, 'Canceled'), 'CANCELLED');
    assert.equal(mapShiprocketStatus(9, 'RTO Initiated'), 'RTO_INITIATED');
    assert.equal(mapShiprocketStatus(10, 'RTO Delivered'), 'RTO_DELIVERED');
    assert.equal(mapShiprocketStatus(undefined, 'Out For Delivery'), 'OUT_FOR_DELIVERY');
    assert.equal(mapShiprocketStatus(undefined, 'Delivered'), 'DELIVERED');
  });

  it('ShiprocketProvider in LIVE mode formats /orders/create/adhoc payload and rejects missing shipment_id', async () => {
    const provider = new ShiprocketProvider({
      isMock: false,
      email: 'api@test.com',
      password: 'secret',
    });

    let capturedPayload = null;
    provider.client = {
      resolvePickupLocation: async () => 'Primary',
      createAdhocOrder: async (payload) => {
        capturedPayload = payload;
        return { order_id: 16167171, shipment_id: 15289123, status: 'NEW' };
      },
    };

    const result = await provider.createShipment({
      order: {
        id: 'order-1',
        orderNumber: 'ORD-20261218-ABCD',
        createdAt: '2026-12-18T10:30:00.000Z',
        total: 1299,
        user: { email: 'buyer@umaenterprises.com' },
      },
      shippingAddress: {
        fullName: 'Rahul Kumar Sharma',
        streetAddress: '12 MG Road',
        apartment: 'Suite 4',
        city: 'Patna',
        state: 'Bihar',
        postalCode: '800001',
        country: 'India',
        phone: '+91 98765-43210',
      },
      items: [{ productName: 'Brass Lamp', productSku: 'BL-01', quantity: 2, unitPrice: 649.5 }],
      packageDetails: { weight: 0.8, length: 20, breadth: 15, height: 10 },
      pickupDetails: { pickupLocation: 'Primary Fulfillment Center' },
      isCod: false,
    });

    assert.equal(capturedPayload.pickup_location, 'Primary');
    assert.equal(capturedPayload.order_date, '2026-12-18 10:30');
    assert.equal(capturedPayload.billing_email, 'buyer@umaenterprises.com');
    assert.equal(capturedPayload.billing_phone, '9876543210');
    assert.equal(capturedPayload.billing_customer_name, 'Rahul');
    assert.equal(capturedPayload.billing_last_name, 'Kumar Sharma');
    assert.equal(result.providerShipmentId, '15289123');
    assert.equal(result.providerOrderId, '16167171');

    // Verify missing shipment_id throws instead of storing "undefined"
    provider.client.createAdhocOrder = async () => ({ message: 'Wrong Pickup location entered' });
    await assert.rejects(
      () =>
        provider.createShipment({
          order: { id: 'order-2', orderNumber: 'ORD-FAIL', createdAt: new Date(), total: 500 },
          shippingAddress: { fullName: 'Test', streetAddress: 'Street', city: 'City', state: 'State', postalCode: '800001', phone: '9876543210' },
          items: [{ productName: 'Item', productSku: 'SKU', quantity: 1, unitPrice: 500 }],
          packageDetails: { weight: 0.5, length: 10, breadth: 10, height: 5 },
          isCod: false,
        }),
      /Wrong Pickup location entered/
    );
  });

  it('ShiprocketClient uses documented /courier/generate/label and /courier/generate/pickup endpoints', async () => {
    const client = new ShiprocketClient({ email: 'a@b.com', password: 'pw' });
    const calls = [];
    client._rawRequest = async (endpoint, options) => {
      calls.push({ endpoint, body: JSON.parse(options.body) });
      return { ok: true };
    };

    await client.generateLabel({ shipmentId: '15289123' });
    await client.requestPickup({ shipmentId: '15289123', pickupDate: new Date('2026-12-19T10:00:00Z') });

    assert.equal(calls[0].endpoint, '/courier/generate/label');
    assert.deepEqual(calls[0].body, { shipment_id: [15289123] });
    assert.equal(calls[1].endpoint, '/courier/generate/pickup');
    assert.deepEqual(calls[1].body, { shipment_id: [15289123], pickup_date: ['2026-12-19'] });
  });
});
