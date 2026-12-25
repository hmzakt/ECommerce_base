import { shipmentRepository } from '../repositories/shipment.repository.js';
import { shippingSettingsRepository } from '../repositories/shippingSettings.repository.js';
import { shippingProviderRepository } from '../repositories/shippingProvider.repository.js';
import { logisticsService } from '../services/logistics.service.js';
import { ShippingProviderFactory } from '../providers/provider.factory.js';
import { CourierSelectionService } from '../engine/courierSelection.service.js';
import { sendSuccess } from '../../../common/utils/response.js';
import { buildPaginationMeta } from '../../../common/utils/response.js';
import { encryptData } from '../../../common/utils/crypto.js';
import { AppError } from '../../../common/errors/AppError.js';
import { ErrorCodes } from '../../../common/errors/errorCodes.js';

function formatSettingsResponse(settings) {
  const originAddress = {
    streetAddress: settings.warehouseAddress?.addressLine1 || settings.warehouseAddress?.streetAddress || '',
    city: settings.warehouseAddress?.city || '',
    state: settings.warehouseAddress?.state || '',
    postalCode: settings.warehouseAddress?.pincode || settings.warehouseAddress?.postalCode || '',
    country: settings.warehouseAddress?.country || 'India',
    contactPhone: settings.warehouseAddress?.phone || settings.warehouseAddress?.contactPhone || '',
    contactEmail: settings.warehouseAddress?.email || settings.warehouseAddress?.contactEmail || '',
  };

  const fallbackDimensions = {
    defaultPackageWeight: Number(settings.defaultPackageWeight || 0.5),
    defaultLength: Number(settings.defaultPackageDimensions?.length || 20),
    defaultBreadth: Number(settings.defaultPackageDimensions?.breadth || 15),
    defaultHeight: Number(settings.defaultPackageDimensions?.height || 10),
  };

  const strategyWeights = {
    costWeight: Number(settings.strategyWeights?.cost ?? settings.strategyWeights?.costWeight ?? 0.4),
    speedWeight: Number(settings.strategyWeights?.speed ?? settings.strategyWeights?.speedWeight ?? 0.4),
    ratingWeight: Number(settings.strategyWeights?.rating ?? settings.strategyWeights?.ratingWeight ?? 0.2),
  };

  return {
    ...settings,
    originAddress,
    fallbackDimensions,
    selectionStrategy: settings.courierSelectionStrategy || 'BALANCED',
    strategyWeights,
  };
}

export const adminShippingController = {
  /**
   * GET /admin/shipping/shipments
   * List paginated shipments with status, search, and date filters.
   */
  getShipments: async (req, res) => {
    const { page = 1, limit = 20, status, search, fromDate, toDate } = req.query;
    const skip = (Number(page) - 1) * Number(limit);

    const [shipments, total] = await Promise.all([
      shipmentRepository.findMany({
        skip,
        take: Number(limit),
        status,
        search,
        fromDate,
        toDate,
      }),
      shipmentRepository.countMany({ status, search, fromDate, toDate }),
    ]);

    sendSuccess(res, {
      message: 'Shipments retrieved successfully',
      data: { shipments },
      meta: buildPaginationMeta({ total, page: Number(page), limit: Number(limit) }),
    });
  },

  /**
   * GET /admin/shipping/shipments/:id
   * Get detailed shipment records with tracking event history and attempts.
   */
  getShipmentById: async (req, res) => {
    const shipment = await shipmentRepository.findById(req.params.id);
    if (!shipment) {
      throw AppError.notFound('Shipment not found', ErrorCodes.NOT_FOUND);
    }

    sendSuccess(res, {
      message: 'Shipment details retrieved successfully',
      data: { shipment },
    });
  },

  /**
   * GET /admin/shipping/orders/:orderId/courier-options
   * Live rate card and courier serviceability check for an order.
   */
  getCourierOptions: async (req, res) => {
    const options = await logisticsService.getCourierOptionsForOrder(req.params.orderId);

    sendSuccess(res, {
      message: 'Courier serviceability and quotes retrieved successfully',
      data: options,
    });
  },

  /**
   * POST /admin/shipping/rates
   * Check courier rates for an order or manual dimension specs.
   */
  checkRates: async (req, res) => {
    const { orderId, destinationPincode, weight, length, breadth, height, declaredValue, isCod } = req.body;
    const settings = await shippingSettingsRepository.getSettings();

    let metrics;
    let availableCouriers = [];
    let recommendedCourier = null;
    let strategyUsed = settings.courierSelectionStrategy || 'BALANCED';

    if (orderId) {
      const options = await logisticsService.getCourierOptionsForOrder(orderId);
      metrics = options.packageMetrics;
      availableCouriers = options.availableCouriers || [];
      recommendedCourier = options.recommendation?.selectedCourier || null;
      strategyUsed = options.recommendation ? settings.courierSelectionStrategy : 'BALANCED';
    } else {
      const provider = ShippingProviderFactory.getProvider(settings.defaultProviderCode);
      const dims = {
        length: Number(length || settings.defaultPackageDimensions?.length || 20),
        breadth: Number(breadth || settings.defaultPackageDimensions?.breadth || 15),
        height: Number(height || settings.defaultPackageDimensions?.height || 10),
      };
      metrics = {
        weight: Number(weight || settings.defaultPackageWeight || 0.5),
        ...dims,
      };

      const pickupPincode = settings.warehouseAddress?.pincode || '122015';
      const serviceability = await provider.checkServiceability({
        pickupPincode,
        deliveryPincode: destinationPincode || '110001',
        weight: metrics.weight,
        cod: Boolean(isCod),
        dimensions: metrics,
        declaredValue: Number(declaredValue || 1000),
      });

      availableCouriers = serviceability.couriers || [];
      if (availableCouriers.length > 0) {
        const recommendation = CourierSelectionService.selectCourier(availableCouriers, {
          strategy: settings.courierSelectionStrategy,
          weights: settings.strategyWeights,
          isCod: Boolean(isCod),
          allowedCouriers: settings.allowedCouriers,
        });
        recommendedCourier = recommendation.selectedCourier;
      }
    }

    const normalizeCourier = (c) => ({
      courierId: c.courierCompanyId,
      courierName: c.courierName,
      rate: Number(c.rate),
      estimatedDays: c.estimatedDeliveryDays ?? (c.estimatedDays ?? 3),
      rating: c.rating !== null && c.rating !== undefined ? Number(c.rating) : 4.2,
      isCod: Boolean(c.isCodAvailable ?? c.isCod),
      score: c.compositeScore ?? c.score,
    });

    sendSuccess(res, {
      message: 'Rates retrieved successfully',
      data: {
        metrics,
        availableCouriers: availableCouriers.map(normalizeCourier),
        recommendedCourier: recommendedCourier ? normalizeCourier(recommendedCourier) : null,
        strategyUsed,
      },
    });
  },

  /**
   * POST /admin/shipping/orders/:orderId/assign-courier
   * Admin selects preferred courier from Shiprocket and dispatches shipment.
   */
  assignCourier: async (req, res) => {
    const courierId = req.body?.courierId || req.body?.overrideCourierId;
    const shipment = await logisticsService.processOrderShipment(req.params.orderId, {
      overrideCourierId: courierId,
      correlationId: `admin-assign-${Date.now()}`,
    });

    sendSuccess(res, {
      message: 'Courier assigned and shipment processed successfully',
      data: { shipment },
      statusCode: 201,
    });
  },

  /**
   * POST /admin/shipping/orders/:orderId/create-shipment
   * Manual shipment creation or reprocessing with optional courier override.
   */
  createShipment: async (req, res) => {
    const courierId = req.body?.courierId || req.body?.overrideCourierId;
    const shipment = await logisticsService.processOrderShipment(req.params.orderId, {
      overrideCourierId: courierId,
      correlationId: `admin-trigger-${Date.now()}`,
    });

    sendSuccess(res, {
      message: 'Shipment processing completed successfully',
      data: { shipment },
      statusCode: 201,
    });
  },

  /**
   * POST /admin/shipping/shipments/:id/assign-awb
   * Manually request or assign AWB for an existing shipment.
   */
  assignAwb: async (req, res) => {
    const shipment = await shipmentRepository.findById(req.params.id);
    if (!shipment) {
      throw AppError.notFound('Shipment not found', ErrorCodes.NOT_FOUND);
    }

    if (!shipment.externalShipmentId) {
      throw AppError.badRequest('Shipment has not been registered with external provider.', ErrorCodes.BAD_REQUEST);
    }

    const provider = ShippingProviderFactory.getProvider(shipment.shippingProvider);
    let awbResult;
    try {
      awbResult = await provider.generateAwb({
        providerShipmentId: shipment.externalShipmentId,
        courierCompanyId: shipment.courierCompanyId,
      });
    } catch (err) {
      throw AppError.badRequest(err.message || 'Failed to assign AWB with courier provider.', ErrorCodes.BAD_REQUEST);
    }

    const updated = await shipmentRepository.updateShipment(shipment.id, {
      awbCode: awbResult.awbCode,
      courierName: awbResult.courierName || shipment.courierName,
      trackingUrl: awbResult.trackingUrl,
      status: 'AWB_ASSIGNED',
    });

    await shipmentRepository.recordEvent({
      shipmentId: shipment.id,
      eventCode: 'AWB_ASSIGNED',
      eventStatus: 'AWB_ASSIGNED',
      eventDescription: `AWB ${awbResult.awbCode} manually assigned by Admin`,
      eventSource: 'ADMIN',
      externalEventId: `${awbResult.awbCode}-ADMIN-ASSIGN`,
    });

    sendSuccess(res, {
      message: 'AWB assigned successfully',
      data: { shipment: updated },
    });
  },

  /**
   * POST /admin/shipping/shipments/:id/request-pickup & POST /admin/shipping/shipments/:id/pickup
   * Request warehouse courier pickup.
   */
  requestPickup: async (req, res) => {
    const shipment = await shipmentRepository.findById(req.params.id);
    if (!shipment) {
      throw AppError.notFound('Shipment not found', ErrorCodes.NOT_FOUND);
    }

    if (!shipment.externalShipmentId) {
      throw AppError.badRequest('Shipment has not been registered with external provider yet.', ErrorCodes.BAD_REQUEST);
    }

    if (!shipment.awbCode) {
      const lastAwbFailure = (shipment.attempts || []).find(
        (a) => a.operation === 'GENERATE_AWB' && a.status === 'FAILED' && a.errorMessage
      );
      const reason = lastAwbFailure
        ? `Cannot schedule pickup before an AWB is assigned. Last AWB error: ${lastAwbFailure.errorMessage}`
        : 'Cannot schedule pickup before an AWB is assigned. Please assign an AWB first.';
      throw AppError.badRequest(reason, ErrorCodes.BAD_REQUEST);
    }

    const provider = ShippingProviderFactory.getProvider(shipment.shippingProvider);
    let pickupResult;
    try {
      pickupResult = await provider.requestPickup({
        providerShipmentId: shipment.externalShipmentId,
        pickupDate: req.body?.pickupDate || new Date(),
      });
    } catch (err) {
      throw AppError.badRequest(err.message || 'Failed to schedule pickup with courier provider.', ErrorCodes.BAD_REQUEST);
    }

    const updated = await shipmentRepository.updateShipment(shipment.id, {
      pickupRequestId: pickupResult.pickupToken,
      pickupScheduledDate: pickupResult.pickupDate,
      status: 'PICKUP_REQUESTED',
    });

    await shipmentRepository.recordEvent({
      shipmentId: shipment.id,
      eventCode: 'PICKUP_REQUESTED',
      eventStatus: 'PICKUP_REQUESTED',
      eventDescription: `Pickup scheduled by Admin. Token: ${pickupResult.pickupToken}`,
      eventSource: 'ADMIN',
      externalEventId: `${pickupResult.pickupToken}-ADMIN-PICKUP`,
    });

    sendSuccess(res, {
      message: 'Courier pickup scheduled successfully',
      data: {
        shipment: updated,
        pickupRequestId: pickupResult.pickupToken,
        pickupScheduledDate: pickupResult.pickupDate,
        status: updated.status,
      },
    });
  },

  /**
   * GET/POST /admin/shipping/shipments/:id/label
   * Retrieve or generate printable shipping label.
   */
  getShippingLabel: async (req, res) => {
    const shipment = await shipmentRepository.findById(req.params.id);
    if (!shipment) {
      throw AppError.notFound('Shipment not found', ErrorCodes.NOT_FOUND);
    }

    let labelUrl = shipment.labelUrl;

    if (!labelUrl && shipment.externalShipmentId) {
      if (!shipment.awbCode) {
        const lastAwbFailure = (shipment.attempts || []).find(
          (a) => a.operation === 'GENERATE_AWB' && a.status === 'FAILED' && a.errorMessage
        );
        const reason = lastAwbFailure
          ? `Cannot generate label before an AWB is assigned. Last AWB error: ${lastAwbFailure.errorMessage}`
          : 'Cannot generate label before an AWB is assigned. Please assign an AWB first.';
        throw AppError.badRequest(reason, ErrorCodes.BAD_REQUEST);
      }

      const provider = ShippingProviderFactory.getProvider(shipment.shippingProvider);
      let labelResult;
      try {
        labelResult = await provider.generateShippingLabel({
          providerShipmentId: shipment.externalShipmentId,
          awbCode: shipment.awbCode,
        });
      } catch (err) {
        throw AppError.badRequest(err.message || 'Failed to generate shipping label.', ErrorCodes.BAD_REQUEST);
      }

      if (labelResult.labelUrl) {
        labelUrl = labelResult.labelUrl;
        await shipmentRepository.updateShipment(shipment.id, {
          labelUrl: labelResult.labelUrl,
          manifestUrl: labelResult.manifestUrl,
          invoiceUrl: labelResult.invoiceUrl,
        });
      }
    }

    sendSuccess(res, {
      message: 'Shipping label retrieved successfully',
      data: {
        shipmentId: shipment.id,
        awbCode: shipment.awbCode,
        labelUrl,
        manifestUrl: shipment.manifestUrl,
        invoiceUrl: shipment.invoiceUrl,
      },
    });
  },

  /**
   * POST /admin/shipping/shipments/:id/cancel
   * Cancel an eligible active shipment.
   */
  cancelShipment: async (req, res) => {
    const reason = req.body?.reason || 'Cancelled by administrator';
    const updated = await logisticsService.cancelShipment(req.params.id, reason);

    sendSuccess(res, {
      message: 'Shipment cancelled successfully',
      data: { shipment: updated },
    });
  },

  /**
   * POST /admin/shipping/shipments/:id/sync-tracking
   * Pull live tracking milestones from courier provider.
   */
  syncTracking: async (req, res) => {
    const shipment = await logisticsService.syncTracking(req.params.id);

    sendSuccess(res, {
      message: 'Tracking history synchronized successfully',
      data: {
        shipment,
        events: shipment?.events || [],
      },
    });
  },

  /**
   * POST /admin/shipping/sync-all
   * Trigger automatic synchronization for all active trackable shipments.
   */
  syncAllActiveShipments: async (req, res) => {
    const result = await logisticsService.syncAllActiveShipments();

    sendSuccess(res, {
      message: `Synchronized ${result.updatedCount} of ${result.totalChecked} active shipments`,
      data: result,
    });
  },

  /**
   * GET /admin/shipping/settings
   * Retrieve shipping logistics settings.
   */
  getSettings: async (req, res) => {
    const settings = await shippingSettingsRepository.getSettings();

    sendSuccess(res, {
      message: 'Shipping settings retrieved successfully',
      data: { settings: formatSettingsResponse(settings) },
    });
  },

  /**
   * PUT /admin/shipping/settings
   * Update shipping logistics settings.
   */
  updateSettings: async (req, res) => {
    const body = { ...req.body };
    const payload = {};

    if (typeof body.autoCreateShipment === 'boolean') {
      payload.autoCreateShipment = body.autoCreateShipment;
    }
    if (body.defaultProviderCode) {
      payload.defaultProviderCode = body.defaultProviderCode;
    }
    if (body.courierSelectionStrategy || body.selectionStrategy) {
      payload.courierSelectionStrategy = body.courierSelectionStrategy || body.selectionStrategy;
    }
    if (body.allowedCouriers) {
      payload.allowedCouriers = body.allowedCouriers;
    }
    if (body.freeShippingThreshold !== undefined) {
      payload.freeShippingThreshold = body.freeShippingThreshold;
    }
    if (body.retryPolicy) {
      payload.retryPolicy = body.retryPolicy;
    }

    // Convert strategyWeights
    if (body.strategyWeights) {
      payload.strategyWeights = {
        cost: body.strategyWeights.cost ?? body.strategyWeights.costWeight ?? 0.4,
        speed: body.strategyWeights.speed ?? body.strategyWeights.speedWeight ?? 0.4,
        rating: body.strategyWeights.rating ?? body.strategyWeights.ratingWeight ?? 0.2,
      };
    }

    // Convert warehouseAddress / originAddress
    if (body.warehouseAddress) {
      payload.warehouseAddress = body.warehouseAddress;
    } else if (body.originAddress) {
      payload.warehouseAddress = {
        name: body.originAddress.name || 'Primary Fulfillment Center',
        company: body.originAddress.company || 'Uma Enterprises',
        phone: body.originAddress.contactPhone || body.originAddress.phone || '9876543210',
        email: body.originAddress.contactEmail || body.originAddress.email || '',
        addressLine1: body.originAddress.streetAddress || body.originAddress.addressLine1 || '',
        city: body.originAddress.city || '',
        state: body.originAddress.state || '',
        pincode: body.originAddress.postalCode || body.originAddress.pincode || '',
        country: body.originAddress.country || 'India',
      };
    }

    // Convert dimensions & weight
    if (body.defaultPackageWeight !== undefined) {
      payload.defaultPackageWeight = body.defaultPackageWeight;
    } else if (body.fallbackDimensions?.defaultPackageWeight !== undefined) {
      payload.defaultPackageWeight = body.fallbackDimensions.defaultPackageWeight;
    }

    if (body.defaultPackageDimensions) {
      payload.defaultPackageDimensions = body.defaultPackageDimensions;
    } else if (body.fallbackDimensions) {
      payload.defaultPackageDimensions = {
        length: body.fallbackDimensions.defaultLength || 20,
        breadth: body.fallbackDimensions.defaultBreadth || 15,
        height: body.fallbackDimensions.defaultHeight || 10,
      };
    }

    const updated = await shippingSettingsRepository.updateSettings(payload);

    sendSuccess(res, {
      message: 'Shipping settings updated successfully',
      data: { settings: formatSettingsResponse(updated) },
    });
  },

  /**
   * GET /admin/shipping/providers
   * List all logistics provider integrations.
   */
  getProviders: async (req, res) => {
    const providers = await shippingProviderRepository.findAll();

    sendSuccess(res, {
      message: 'Shipping providers retrieved successfully',
      data: {
        providers: providers.map((p) => ({
          id: p.id,
          providerName: p.code,
          providerType: p.providerType,
          isActive: p.isActive,
          isMock: p.environment === 'SANDBOX' || Boolean(p.config?.isMock),
          hasCredentials: Boolean(p.hasCredentials),
          environment: p.environment,
          code: p.code,
          name: p.name,
          updatedAt: p.updatedAt,
        })),
      },
    });
  },

  /**
   * PATCH /admin/shipping/providers/:id & PUT /admin/shipping/providers/:id
   * Update provider configuration & encrypted credentials. Accepts UUID or provider name (e.g. SHIPROCKET).
   */
  updateProvider: async (req, res) => {
    const { id } = req.params;
    const { isActive, isMock, environment, credentials, config: providerConfig } = req.body;

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    const existing = isUuid
      ? await shippingProviderRepository.findById(id)
      : await shippingProviderRepository.findByCode(id);

    if (!existing) {
      throw AppError.notFound('Shipping provider not found', ErrorCodes.NOT_FOUND);
    }

    const updateData = {};
    if (typeof isActive === 'boolean') updateData.isActive = isActive;
    if (environment) updateData.environment = environment;
    if (typeof isMock === 'boolean') {
      updateData.environment = isMock ? 'SANDBOX' : 'PRODUCTION';
    }
    if (providerConfig) updateData.config = providerConfig;

    // Encrypt credentials before persisting to DB
    if (credentials) {
      updateData.credentialsCipher = encryptData(credentials);
    }

    const updated = await shippingProviderRepository.update(existing.id, updateData);

    sendSuccess(res, {
      message: 'Shipping provider updated successfully',
      data: {
        provider: {
          id: updated.id,
          providerName: updated.code,
          code: updated.code,
          name: updated.name,
          isActive: updated.isActive,
          isMock: updated.environment === 'SANDBOX',
          environment: updated.environment,
          hasCredentials: Boolean(updated.credentialsCipher),
          config: updated.config,
          updatedAt: updated.updatedAt,
        },
      },
    });
  },
};
