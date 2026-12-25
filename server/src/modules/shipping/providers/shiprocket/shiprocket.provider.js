import { BaseShippingProvider } from '../BaseShippingProvider.js';
import { ShiprocketClient } from './shiprocket.client.js';
import { ShiprocketMock } from './shiprocket.mock.js';
import {
  NormalizedCourierRate,
  NormalizedShipmentResult,
  NormalizedAwbResult,
  NormalizedLabelResult,
  NormalizedPickupResult,
  NormalizedTrackingResult,
  NormalizedTrackingEvent,
} from '../models/normalizedModels.js';
import { logger } from '../../../../common/logger/index.js';
import { config } from '../../../../config/index.js';

const SHIPROCKET_STATUS_CODE_MAP = {
  1: 'AWB_ASSIGNED',
  2: 'AWB_ASSIGNED', // Label Generated
  3: 'PICKUP_REQUESTED', // Pickup Scheduled
  4: 'PICKUP_REQUESTED', // Pickup Queued
  5: 'PICKUP_REQUESTED', // Manifest Generated
  6: 'IN_TRANSIT', // Shipped
  7: 'DELIVERED',
  8: 'CANCELLED',
  9: 'RTO_INITIATED',
  10: 'RTO_DELIVERED',
  12: 'DELIVERY_FAILED', // Lost
  13: 'PICKUP_REQUESTED', // Pickup Error
  14: 'RTO_INITIATED', // RTO Acknowledged
  15: 'PICKUP_REQUESTED', // Pickup Rescheduled
  16: 'CANCELLED', // Cancellation Requested
  17: 'OUT_FOR_DELIVERY',
  18: 'IN_TRANSIT',
  19: 'PICKUP_REQUESTED', // Out For Pickup
  20: 'PICKUP_REQUESTED', // Pickup Exception
  21: 'DELIVERY_FAILED', // Undelivered
  22: 'IN_TRANSIT', // Delayed
  42: 'PICKED_UP',
};

export function mapShiprocketStatus(shipmentStatusCode, currentStatusStr) {
  const numericCode = Number(shipmentStatusCode);
  if (Number.isFinite(numericCode) && SHIPROCKET_STATUS_CODE_MAP[numericCode]) {
    return SHIPROCKET_STATUS_CODE_MAP[numericCode];
  }

  const s = String(currentStatusStr || '').trim().toUpperCase();
  if (!s) return 'IN_TRANSIT';

  if (s.includes('RTO DELIVERED')) return 'RTO_DELIVERED';
  if (s.includes('RTO')) return 'RTO_INITIATED';
  if (s.includes('DELIVERED') && !s.includes('UNDELIVERED')) return 'DELIVERED';
  if (s.includes('OUT FOR DELIVERY')) return 'OUT_FOR_DELIVERY';
  if (s.includes('PICKED UP') || s.includes('ORDER PICKED')) return 'PICKED_UP';
  if (s.includes('PICKUP') || s.includes('MANIFEST')) return 'PICKUP_REQUESTED';
  if (s.includes('AWB')) return 'AWB_ASSIGNED';
  if (s.includes('CANCEL')) return 'CANCELLED';
  if (s.includes('UNDELIVERED') || s.includes('FAILED') || s.includes('NDR') || s.includes('LOST')) {
    return 'DELIVERY_FAILED';
  }
  if (s.includes('TRANSIT') || s.includes('SHIPPED') || s.includes('DISPATCHED')) return 'IN_TRANSIT';

  return 'IN_TRANSIT';
}

function sanitizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return digits || '9999999999';
}

export class ShiprocketProvider extends BaseShippingProvider {
  constructor(providerConfig = {}) {
    super('SHIPROCKET', providerConfig);

    const email = providerConfig.email || config.shipping.shiprocketEmail;
    const password = providerConfig.password || config.shipping.shiprocketPassword;
    const baseUrl = providerConfig.baseUrl || config.shipping.shiprocketBaseUrl;

    this.isMock = Boolean(
      config.shipping.isMock ||
      providerConfig.isMock ||
      !email ||
      !password
    );

    if (this.isMock) {
      logger.info('ShiprocketProvider initialized in MOCK / SANDBOX mode.');
      this.mockAdapter = new ShiprocketMock();
    } else {
      logger.info({ email }, 'ShiprocketProvider initialized in LIVE API mode.');
      this.client = new ShiprocketClient({
        baseUrl,
        email,
        password,
      });
    }
  }

  async authenticate() {
    if (this.isMock) {
      return { token: 'mock-shiprocket-token', expiresAt: new Date(Date.now() + 864000000) };
    }
    const token = await this.client.authenticate();
    return { token, expiresAt: this.client.tokenExpiresAt };
  }

  async checkServiceability(params) {
    if (this.isMock) {
      return this.mockAdapter.checkServiceability(params);
    }

    try {
      const response = await this.client.checkServiceability({
        pickupPincode: params.pickupPincode,
        deliveryPincode: params.deliveryPincode,
        weight: params.weight || 0.5,
        cod: params.cod ? 1 : 0,
        length: params.dimensions?.length,
        breadth: params.dimensions?.breadth,
        height: params.dimensions?.height,
        declaredValue: params.declaredValue,
      });

      const companies = response?.data?.available_courier_companies || [];
      const couriers = companies.map((c) => {
        let deliveryDate = null;
        if (c.etd_hours) {
          deliveryDate = new Date(Date.now() + c.etd_hours * 3600 * 1000);
        } else if (c.estimated_delivery_days) {
          deliveryDate = new Date(Date.now() + c.estimated_delivery_days * 24 * 3600 * 1000);
        }

        return new NormalizedCourierRate({
          courierCompanyId: c.courier_company_id,
          courierName: c.courier_name,
          rate: Number(c.rate),
          estimatedDeliveryDays: c.estimated_delivery_days ? Number(c.estimated_delivery_days) : null,
          estimatedDeliveryDate: deliveryDate,
          rating: c.rating ? Number(c.rating) : null,
          isCodAvailable: Boolean(c.cod),
          cutoffTime: c.cutoff_time || null,
          trackingPerformance: c.tracking_performance || null,
          raw: c,
        });
      });

      return {
        serviceable: couriers.length > 0,
        availableCourierCount: couriers.length,
        couriers,
      };
    } catch (err) {
      logger.error({ err: err.message, params }, 'Shiprocket serviceability check failed');
      throw err;
    }
  }

  async calculateShippingRate(params) {
    const result = await this.checkServiceability(params);
    return result.couriers;
  }

  async createShipment(params) {
    if (this.isMock) {
      return this.mockAdapter.createShipment(params);
    }

    const { order, shippingAddress, items, packageDetails, pickupDetails, isCod, courierCompanyId } = params;

    // Transform order items into Shiprocket format
    const orderItems = items.map((item) => ({
      name: item.productName || 'Product',
      sku: item.productSku || item.productId || 'SKU-DEFAULT',
      units: Math.max(1, Number(item.quantity || 1)),
      selling_price: Number(item.unitPrice || 0),
      discount: 0,
      tax: 0,
    }));

    // Split customer name into first and last name
    const nameParts = (shippingAddress.fullName || '').trim().split(/\s+/);
    const firstName = nameParts[0] || 'Customer';
    const lastName = nameParts.slice(1).join(' ') || '.';

    const resolvedPickupLocation = await this.client.resolvePickupLocation(pickupDetails?.pickupLocation);
    const orderDate = new Date(order.createdAt || Date.now())
      .toISOString()
      .slice(0, 16)
      .replace('T', ' ');

    const payload = {
      order_id: order.orderNumber,
      order_date: orderDate,
      pickup_location: resolvedPickupLocation,
      billing_customer_name: firstName,
      billing_last_name: lastName,
      billing_address: shippingAddress.streetAddress,
      billing_address_2: shippingAddress.apartment || '',
      billing_city: shippingAddress.city,
      billing_pincode: String(shippingAddress.postalCode || '').trim(),
      billing_state: shippingAddress.state,
      billing_country: shippingAddress.country || 'India',
      billing_email: order.user?.email || 'customer@umaenterprises.com',
      billing_phone: sanitizePhone(shippingAddress.phone),
      shipping_is_billing: true,
      order_items: orderItems,
      payment_method: isCod ? 'COD' : 'Prepaid',
      sub_total: Number(order.total),
      length: Math.max(1, Number(packageDetails?.length || 15)),
      breadth: Math.max(1, Number(packageDetails?.breadth || 10)),
      height: Math.max(1, Number(packageDetails?.height || 5)),
      weight: Math.max(0.1, Number(packageDetails?.weight || 0.5)),
    };

    try {
      const response = await this.client.createAdhocOrder(payload);

      if (!response?.shipment_id) {
        const errorDetail =
          response?.message ||
          (response?.errors ? JSON.stringify(response.errors) : null) ||
          JSON.stringify(response);
        throw new Error(`Shiprocket did not return a shipment_id: ${errorDetail}`);
      }

      return new NormalizedShipmentResult({
        providerShipmentId: String(response.shipment_id),
        providerOrderId: response.order_id ? String(response.order_id) : null,
        status: 'SHIPMENT_CREATED',
        courierCompanyId,
        shippingCost: 0.0,
        awbCode: response.awb_code || null,
        raw: response,
      });
    } catch (err) {
      logger.error({ err: err.message, orderId: order.id, orderNumber: order.orderNumber }, 'Shiprocket order creation failed');
      throw err;
    }
  }

  async generateAwb(params) {
    if (this.isMock) {
      return this.mockAdapter.generateAwb(params);
    }

    try {
      const response = await this.client.assignAwb({
        shipmentId: params.providerShipmentId,
        courierId: params.courierCompanyId,
      });

      const data = response?.response?.data || response;
      const awbCode = data?.awb_code;
      if (response?.awb_assign_status === 0 || !awbCode) {
        const assignErr =
          data?.awb_assign_error ||
          data?.error ||
          response?.message ||
          'No AWB assigned by Shiprocket.';
        throw new Error(assignErr);
      }

      return new NormalizedAwbResult({
        awbCode,
        courierCompanyId: data.courier_company_id || params.courierCompanyId,
        courierName: data.courier_name,
        trackingUrl: `https://shiprocket.co/tracking/${awbCode}`,
        raw: response,
      });
    } catch (err) {
      logger.error({ err: err.message, params }, 'Shiprocket AWB assignment failed');
      throw err;
    }
  }

  async generateShippingLabel(params) {
    if (this.isMock) {
      return this.mockAdapter.generateShippingLabel(params);
    }

    try {
      const response = await this.client.generateLabel({
        shipmentId: params.providerShipmentId,
      });

      return new NormalizedLabelResult({
        labelUrl: response.label_url,
        invoiceUrl: response.invoice_url || null,
        manifestUrl: response.manifest_url || null,
        raw: response,
      });
    } catch (err) {
      logger.error({ err: err.message, params }, 'Shiprocket label generation failed');
      throw err;
    }
  }

  async requestPickup(params) {
    if (this.isMock) {
      return this.mockAdapter.requestPickup(params);
    }

    try {
      const response = await this.client.requestPickup({
        shipmentId: params.providerShipmentId,
        pickupDate: params.pickupDate,
      });

      const tokenNumber = response?.response?.pickup_token_number || response?.pickup_token_number || 'PICKUP_REQUESTED';

      return new NormalizedPickupResult({
        pickupToken: tokenNumber,
        pickupDate: params.pickupDate || new Date(),
        status: 'PICKUP_REQUESTED',
        raw: response,
      });
    } catch (err) {
      logger.error({ err: err.message, params }, 'Shiprocket pickup request failed');
      throw err;
    }
  }

  async trackShipment(params) {
    if (this.isMock) {
      return this.mockAdapter.trackShipment(params);
    }

    try {
      const response = await this.client.trackByAwb(params.awbCode);
      const trackData = response?.tracking_data;
      const shipmentTrack = trackData?.shipment_track?.[0] || {};
      const activities = trackData?.shipment_track_activities || [];
      const mappedStatus = mapShiprocketStatus(trackData?.shipment_status, shipmentTrack.current_status);

      const events = activities.map((act, index) => new NormalizedTrackingEvent({
        eventCode: String(act['sr-status'] || 'STATUS_UPDATE'),
        status: mapShiprocketStatus(act['sr-status'], act.status),
        description: act.activity || act.status || 'Shipment update',
        location: act.location || null,
        timestamp: act.date ? new Date(act.date) : new Date(),
        externalEventId: `${params.awbCode}-EVT-${act.date || index}-${act['sr-status'] || index}`,
        raw: act,
      }));

      return new NormalizedTrackingResult({
        awbCode: params.awbCode,
        currentStatus: mappedStatus,
        currentLocation: shipmentTrack.current_location || shipmentTrack.destination || null,
        estimatedDelivery: shipmentTrack.edd ? new Date(shipmentTrack.edd) : null,
        events,
        isDelivered: mappedStatus === 'DELIVERED',
        raw: response,
      });
    } catch (err) {
      logger.error({ err: err.message, params }, 'Shiprocket tracking fetch failed');
      throw err;
    }
  }

  async cancelShipment(params) {
    if (this.isMock) {
      return this.mockAdapter.cancelShipment(params);
    }

    try {
      const response = await this.client.cancelOrder({
        orderIds: [params.providerOrderId],
      });

      return {
        success: true,
        message: 'Shiprocket order cancelled successfully.',
        raw: response,
      };
    } catch (err) {
      logger.error({ err: err.message, params }, 'Shiprocket order cancellation failed');
      throw err;
    }
  }
}
