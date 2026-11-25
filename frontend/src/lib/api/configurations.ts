import {
  configurationPageResponseSchema,
  deleteConfigurationResponseSchema,
  savedConfigurationItemSchema,
} from "../validation/responseSchemas";
import { type ApiRequestOptions, apiRequest, type ApiResponse } from "./client";
import type {
  ConfigurationPageResponse,
  DeleteConfigurationResponse,
  NamedConfigurationInput,
  SavedConfigurationItem,
} from "./types";

export function listConfigurations(
  params: { limit: number; offset: number },
  options?: ApiRequestOptions
): Promise<ApiResponse<ConfigurationPageResponse>> {
  const qs = new URLSearchParams({
    limit: String(params.limit),
    offset: String(params.offset),
  });
  return apiRequest({
    url: `/api/v1/configurations?${qs.toString()}`,
    method: "GET",
    options,
    parseData: (raw) => configurationPageResponseSchema.parse(raw),
  });
}

export function getConfiguration(
  configId: number,
  options?: ApiRequestOptions
): Promise<ApiResponse<SavedConfigurationItem>> {
  return apiRequest({
    url: `/api/v1/configurations/${configId}`,
    method: "GET",
    options,
    parseData: (raw) => savedConfigurationItemSchema.parse(raw),
  });
}

export function createConfiguration(
  payload: NamedConfigurationInput,
  options?: ApiRequestOptions
): Promise<ApiResponse<SavedConfigurationItem>> {
  return apiRequest({
    url: "/api/v1/configurations",
    method: "POST",
    body: payload,
    options,
    parseData: (raw) => savedConfigurationItemSchema.parse(raw),
  });
}

export function deleteConfiguration(
  configId: number,
  options?: ApiRequestOptions
): Promise<ApiResponse<DeleteConfigurationResponse>> {
  return apiRequest({
    url: `/api/v1/configurations/${configId}`,
    method: "DELETE",
    options,
    parseData: (raw) => deleteConfigurationResponseSchema.parse(raw),
  });
}
