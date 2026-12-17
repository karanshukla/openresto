using System.Text.Json;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Services;

/// <summary>
/// Builds structured, versioned JSON payloads for the plugin outbox. Guest PII is only included
/// when the receiving plugin's API key holds <see cref="ApiKeyScopes.Guests"/> read access —
/// mirroring <see cref="BookingGuestVisibility"/> on the REST read surface.
/// </summary>
public static class PluginEventPayloadBuilder
{
    public static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    public static bool PluginCanReadGuests(Plugin plugin)
    {
        if (plugin.ApiKey is null || string.IsNullOrWhiteSpace(plugin.ApiKey.ScopesJson))
        {
            return false;
        }

        List<ApiKeyScopeDto> scopes = ApiKeyScopeDto.ParseList(plugin.ApiKey.ScopesJson);
        return scopes.Any(s =>
            string.Equals(s.Resource, ApiKeyScopes.Guests, StringComparison.Ordinal)
            && (string.Equals(s.Access, ApiKeyScopes.Read, StringComparison.Ordinal)
                || string.Equals(s.Access, ApiKeyScopes.Write, StringComparison.Ordinal)));
    }

    public static List<string> ParseEvents(string? eventsJson)
    {
        if (string.IsNullOrWhiteSpace(eventsJson)) return [];
        try
        {
            return JsonSerializer.Deserialize<List<string>>(eventsJson, JsonOptions) ?? [];
        }
        catch (JsonException)
        {
            return [];
        }
    }

    public static Dictionary<string, JsonElement>? ParseConfig(string? configJson)
    {
        if (string.IsNullOrWhiteSpace(configJson)) return null;
        try
        {
            return JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(configJson, JsonOptions);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public static string BuildBookingPayload(
        string eventType,
        Booking booking,
        Restaurant? restaurant,
        bool includeGuestIdentity,
        DateTime occurredAtUtc,
        BookingStatus? previousStatus = null,
        bool isReplay = false)
    {
        var data = new Dictionary<string, object?>
        {
            ["bookingId"] = booking.Id,
            ["bookingRef"] = booking.BookingRef,
            ["restaurantId"] = booking.RestaurantId,
            ["restaurantName"] = restaurant?.Name ?? booking.Restaurant?.Name ?? string.Empty,
            ["restaurantTimezone"] = restaurant?.Timezone ?? booking.Restaurant?.Timezone ?? "UTC",
            ["date"] = booking.Date,
            ["endTime"] = booking.EndTime,
            ["seats"] = booking.Seats,
            ["status"] = booking.Status.ToString(),
            ["isCancelled"] = booking.IsCancelled,
            ["cancelledAt"] = booking.CancelledAt.HasValue
                ? (booking.CancelledAt.Value.Kind == DateTimeKind.Unspecified
                    ? DateTime.SpecifyKind(booking.CancelledAt.Value, DateTimeKind.Utc)
                    : booking.CancelledAt.Value.ToUniversalTime())
                : null,
            ["sectionId"] = booking.SectionId,
            ["sectionName"] = booking.Section?.Name,
            ["tableId"] = booking.TableId,
            ["tableName"] = booking.Table?.Name,
            ["tableGroupId"] = booking.TableGroupId,
            ["tableGroupName"] = booking.TableGroup?.Name,
        };

        if (previousStatus.HasValue)
        {
            data["previousStatus"] = previousStatus.Value.ToString();
        }

        if (includeGuestIdentity)
        {
            data["customerName"] = booking.CustomerName;
            data["customerEmail"] = booking.CustomerEmail;
            data["specialRequests"] = booking.SpecialRequests;
        }

        return SerializeEnvelope(eventType, occurredAtUtc, booking.RestaurantId, isReplay, data);
    }

    public static string BuildWaitlistPayload(
        string eventType,
        WaitlistEntry entry,
        Restaurant restaurant,
        bool includeGuestIdentity,
        DateTime occurredAtUtc,
        Booking? seatedBooking = null,
        bool isReplay = false)
    {
        var data = new Dictionary<string, object?>
        {
            ["waitlistId"] = entry.Id,
            ["waitlistRef"] = entry.Ref,
            ["number"] = entry.Number,
            ["restaurantId"] = entry.RestaurantId,
            ["restaurantName"] = restaurant.Name,
            ["restaurantTimezone"] = restaurant.Timezone,
            ["seats"] = entry.Seats,
            ["status"] = entry.Status.ToString(),
            ["locale"] = entry.Locale,
            ["bookingId"] = seatedBooking?.Id ?? entry.BookingId,
            ["bookingRef"] = seatedBooking?.BookingRef,
        };

        if (includeGuestIdentity)
        {
            data["customerName"] = entry.Name;
            data["customerEmail"] = entry.Email;
        }

        return SerializeEnvelope(eventType, occurredAtUtc, entry.RestaurantId, isReplay, data);
    }

    public static string BuildTestPayload(Plugin plugin, Restaurant? restaurant, DateTime occurredAtUtc)
    {
        var data = new Dictionary<string, object?>
        {
            ["pluginId"] = plugin.Id,
            ["pluginSlug"] = plugin.Slug,
            ["pluginName"] = plugin.Name,
            ["restaurantId"] = plugin.RestaurantId,
            ["restaurantName"] = restaurant?.Name ?? plugin.Restaurant?.Name,
            ["message"] = "OpenResto plugin connectivity test",
        };

        return SerializeEnvelope(PluginEventTypes.PluginTest, occurredAtUtc, plugin.RestaurantId, isReplay: false, data);
    }

    private static string SerializeEnvelope(
        string eventType,
        DateTime occurredAtUtc,
        int? restaurantId,
        bool isReplay,
        Dictionary<string, object?> data)
    {
        var envelope = new
        {
            version = "1",
            type = eventType,
            occurredAt = occurredAtUtc,
            restaurantId,
            isReplay,
            data,
        };

        string json = JsonSerializer.Serialize(envelope, JsonOptions);
        return json.Length <= PluginPolicy.MaxPayloadJsonLength ? json : PluginPolicy.ScrubbedPayload;
    }
}
