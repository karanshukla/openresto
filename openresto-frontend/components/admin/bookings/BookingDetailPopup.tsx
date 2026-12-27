import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  ActivityIndicator,
  type ViewInstance,
  type ScrollViewInstance,
} from "react-native";
import { useTranslation } from "react-i18next";
import { scrollIntoView } from "@/utils/scrollIntoView";
import { ThemedText } from "@/components/themed-text";
import {
  getAdminBooking,
  getEmailStatus,
  adminDeleteBooking,
  adminExtendBooking,
  adminPurgeBooking,
  sendBookingEmail,
  adminRestoreBooking,
  adminSetBookingStatus,
  adminChargeBookingPayment,
  adminReleaseBookingPayment,
  BookingDetailDto,
  type BookingStatus,
} from "@/api/admin";
import { useEffect, useRef, useState } from "react";
import { useAdminPhone } from "@/hooks/use-admin-phone";
import { useAppTheme } from "@/hooks/use-app-theme";
import ConfirmModal from "@/components/common/ConfirmModal";
import AlertModal from "@/components/common/AlertModal";

import { bookingDetailStyles as styles } from "./booking-detail.styles";
import { BookingDetailsCard } from "./BookingDetailsCard";
import { BookingDetailHeader } from "./BookingDetailHeader";
import { EditBookingForm } from "./EditBookingForm";
import { fmtTimeInZone } from "@/utils/formatters";
import { ExtendBookingActions } from "./ExtendBookingActions";
import { BookingStatusActions } from "./BookingStatusActions";
import { BookingPaymentActions } from "./BookingPaymentActions";
import { EmailGuestForm } from "./EmailGuestForm";
import { composeBookingMoveNotice } from "@/utils/bookingMoveNotice";
import { BookingActionButtons } from "./BookingActionButtons";
import { isPast } from "./StatusBadge";
import { useBookingEditForm } from "./useBookingEditForm";

/**
 * @see [BookingDetailPopup.test.tsx](../../../tests/components/admin/bookings/BookingDetailPopup.test.tsx)
 * — pins that the actions stay busy while a cancel is in flight and come back live for the next
 * booking the same mounted popup is opened on, and that the dialog surface sits beside (not
 * inside) the backdrop dismiss Pressable so its text stays selectable on web.
 */
export function BookingDetailPopup({
  bookingId,
  onClose,
  onMutated,
  initialFocus,
}: {
  bookingId: number | null;
  onClose: () => void;
  onMutated?: () => void;
  /** "extend" (bound to the bookings-list "e" shortcut) scrolls the extend
   * section into view once the booking loads, distinguishing it from a plain
   * "open" (Enter). */
  initialFocus?: "extend";
}) {
  const isPhone = useAdminPhone();
  const { t } = useTranslation();
  const [booking, setBooking] = useState<BookingDetailDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [extending, setExtending] = useState(false);
  const [runsInto, setRunsInto] = useState<string | null>(null);
  const [settingStatus, setSettingStatus] = useState(false);
  const [settlingPayment, setSettlingPayment] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showPurgeConfirm, setShowPurgeConfirm] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [emailSending, setEmailSending] = useState(false);
  const [emailResult, setEmailResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [moveNoticeReady, setMoveNoticeReady] = useState(false);
  const [uncancelling, setUncancelling] = useState(false);
  const [showUncancelConfirm, setShowUncancelConfirm] = useState(false);

  const editForm = useBookingEditForm({
    booking,
    onSaved: (updated, movedFrom) => {
      setBooking(updated);
      onMutated?.();
      // Composing the notice is the step that was missing, not sending it: the admin still reads
      // and sends. Only offered once the write has landed, so a move the conflict check rejected
      // never gets announced to a guest it did not happen to.
      const notice = updated
        ? composeBookingMoveNotice({
            restaurantName: updated.restaurantName,
            bookingRef: updated.bookingRef,
            customerName: updated.customerName,
            fromIso: movedFrom,
            toIso: updated.date,
            timezone: updated.timezone,
          })
        : null;
      if (notice && updated?.customerEmail?.trim() && emailConfigured) {
        setEmailSubject(notice.subject);
        setEmailBody(notice.body);
        setEmailResult(null);
        setMoveNoticeReady(true);
      }
    },
    onError: setErrorMessage,
  });

  const { colors, isDark, primaryColor: PRIMARY } = useAppTheme();
  const borderColor = colors.border;
  const mutedColor = colors.muted;

  const scrollRef = useRef<ScrollViewInstance>(null);
  const extendSectionRef = useRef<ViewInstance>(null);
  const emailSectionRef = useRef<ViewInstance>(null);

  // A form that silently fills itself in reads as a glitch. Bringing it into view is what turns
  // the prefill into an offer the admin can act on or ignore.
  useEffect(() => {
    if (!moveNoticeReady) return;
    const timer = setTimeout(
      () => scrollIntoView(emailSectionRef, scrollRef, { block: "center" }),
      150
    );
    return () => clearTimeout(timer);
  }, [moveNoticeReady]);

  useEffect(() => {
    if (initialFocus !== "extend" || loading || editForm.editing || !booking || booking.isCancelled)
      return;
    const timer = setTimeout(
      () => scrollIntoView(extendSectionRef, scrollRef, { block: "center" }),
      150
    );
    return () => clearTimeout(timer);
    // Depend on booking?.id/isCancelled rather than the whole booking object
    // so an in-place update (e.g. a successful extend refreshing endTime)
    // doesn't re-trigger the scroll-into-view animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFocus, loading, editForm.editing, booking?.id, booking?.isCancelled]);

  useEffect(() => {
    // The popup outlives the booking it was opened for: the screens that host it keep it mounted
    // and only swap the id. A cancel or purge closes it without clearing its own in-flight flag,
    // so anything left set here is what the next booking opens with — a permanently disabled
    // "Cancelling…" on a booking nothing has cancelled.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDeleting(false);
    setUncancelling(false);
    setExtending(false);
    setRunsInto(null);
    setSettingStatus(false);
    setErrorMessage(null);
    if (bookingId === null) {
      setBooking(null);
      editForm.setEditing(false);
      setEmailSubject("");
      setEmailBody("");
      setEmailResult(null);
      setEmailConfigured(false);
      setMoveNoticeReady(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setBooking(null);
    getEmailStatus().then((status) => {
      if (cancelled) return;
      setEmailConfigured(status.isConfigured);
    });
    getAdminBooking(bookingId).then((b) => {
      if (cancelled) return;
      setBooking(b);
      if (b) {
        editForm.resetFromBooking(b);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId]);

  const handleDeleteConfirmed = async () => {
    if (!booking) return;
    setShowDeleteConfirm(false);
    setDeleting(true);
    try {
      await adminDeleteBooking(booking.id);
      onMutated?.();
      onClose();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t("admin.bookings.detail.failedToCancel");
      setDeleting(false);
      setErrorMessage(message);
    }
  };

  const handleExtend = async (minutes: number) => {
    if (!booking) return;
    setExtending(true);
    try {
      const { endTime, nextBookingAt } = await adminExtendBooking(booking.id, minutes);
      setRunsInto(nextBookingAt ?? null);
      setBooking((prev) => (prev ? { ...prev, endTime } : prev));
      onMutated?.();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : t("admin.bookings.detail.failedToUpdate")
      );
    }
    setExtending(false);
  };

  const handleSetStatus = async (status: BookingStatus) => {
    if (!booking) return;
    setSettingStatus(true);
    try {
      setBooking(await adminSetBookingStatus(booking.id, status));
      onMutated?.();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : t("admin.bookings.detail.failedToUpdate")
      );
    }
    setSettingStatus(false);
  };

  const handlePayment = async (action: (id: number) => Promise<BookingDetailDto>) => {
    if (!booking) return;
    setSettlingPayment(true);
    try {
      setBooking(await action(booking.id));
      onMutated?.();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : t("admin.bookings.detail.failedToUpdate")
      );
    }
    setSettlingPayment(false);
  };

  const handleUncancel = async () => {
    if (!booking) return;
    setShowUncancelConfirm(false);
    setUncancelling(true);
    try {
      await adminRestoreBooking(booking.id);
      const updated = await getAdminBooking(booking.id);
      setBooking(updated);
      onMutated?.();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t("admin.bookings.detail.failedToRestore");
      setErrorMessage(message);
    }
    setUncancelling(false);
  };

  const handlePurgeConfirmed = async () => {
    if (!booking) return;
    setShowPurgeConfirm(false);
    setDeleting(true);
    const ok = await adminPurgeBooking(booking.id);
    if (ok) {
      onMutated?.();
      onClose();
    } else {
      setDeleting(false);
      setErrorMessage(t("admin.bookings.detail.failedToPermanentlyDelete"));
    }
  };

  const handleSendEmail = async () => {
    if (!booking) return;
    if (!emailSubject.trim() || !emailBody.trim()) return;
    setEmailSending(true);
    setEmailResult(null);
    const result = await sendBookingEmail(booking.id, emailSubject, emailBody);
    setEmailResult(result);
    setEmailSending(false);
    if (result.ok) {
      setEmailSubject("");
      setEmailBody("");
      setMoveNoticeReady(false);
    }
  };

  return (
    <Modal transparent animationType="fade" visible={bookingId !== null} onRequestClose={onClose}>
      <View
        style={{
          flex: 1,
          backgroundColor: colors.overlay,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t("admin.bookings.detail.closeLabel")}
          // Out of the tab order so react-native-web's ModalFocusTrap lands on the dialog's
          // controls rather than the dismiss backdrop.
          tabIndex={-1}
        />
        <View
          role="dialog"
          aria-modal
          accessibilityViewIsModal
          accessibilityLabel={t("admin.bookings.detail.dialogLabel")}
          style={{
            width: "92%",
            maxWidth: 960,
            maxHeight: "92%",
            backgroundColor: colors.card,
            borderRadius: 16,
            borderWidth: 1,
            borderColor,
            overflow: "hidden",
          }}
        >
          <BookingDetailHeader
            editing={editForm.editing}
            canEdit={!!booking && !booking.isCancelled}
            editLoading={editForm.editLoading}
            loadingRestaurants={editForm.loadingRestaurants}
            borderColor={borderColor}
            mutedColor={mutedColor}
            onStartEdit={editForm.handleStartEdit}
            onCancelEdit={editForm.handleCancelEdit}
            onSaveEdit={editForm.handleSaveEdit}
            onClose={onClose}
          />

          <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 20, gap: 16 }}>
            {loading ? (
              <ActivityIndicator size="large" color={PRIMARY} style={{ marginVertical: 40 }} />
            ) : !booking ? (
              <ThemedText style={{ textAlign: "center", color: mutedColor, marginVertical: 40 }}>
                {t("admin.bookings.detail.notFound")}
              </ThemedText>
            ) : (
              <>
                <View style={[styles.twoCol, isPhone && styles.twoColPhone]}>
                  <View style={!isPhone && styles.colLeft}>
                    <BookingDetailsCard
                      booking={booking}
                      borderColor={borderColor}
                      mutedColor={mutedColor}
                      cardColor={colors.card}
                    />
                  </View>

                  <View style={!isPhone && styles.colRight}>
                    {editForm.editing ? (
                      <EditBookingForm
                        borderColor={borderColor}
                        loadingRestaurants={editForm.loadingRestaurants}
                        restaurantOptions={editForm.restaurantOptions}
                        sectionOptions={editForm.sectionOptions}
                        tableOptions={editForm.tableOptions}
                        seatOptions={editForm.seatOptions}
                        durationOptions={editForm.durationOptions}
                        editRestaurantId={editForm.editRestaurantId}
                        editSectionId={editForm.editSectionId}
                        editTableId={editForm.editTableId}
                        editSeats={editForm.editSeats}
                        editDurationMinutes={editForm.editDurationMinutes}
                        editEmail={editForm.editEmail}
                        editCustomerName={editForm.editCustomerName}
                        editSpecialRequests={editForm.editSpecialRequests}
                        editDate={editForm.editDate}
                        editTime={editForm.editTime}
                        selectedRestaurant={editForm.selectedRestaurant}
                        setEditTableId={editForm.setEditTableId}
                        setEditSeats={editForm.setEditSeats}
                        setEditDurationMinutes={editForm.setEditDurationMinutes}
                        setEditEmail={editForm.setEditEmail}
                        setEditCustomerName={editForm.setEditCustomerName}
                        setEditSpecialRequests={editForm.setEditSpecialRequests}
                        setEditDate={editForm.setEditDate}
                        setEditTime={editForm.setEditTime}
                        handleRestaurantChange={editForm.handleRestaurantChange}
                        handleSectionChange={editForm.handleSectionChange}
                      />
                    ) : !booking.isCancelled ? (
                      <View style={{ gap: 16 }}>
                        <BookingStatusActions
                          booking={booking}
                          busy={settingStatus}
                          onSetStatus={handleSetStatus}
                          borderColor={borderColor}
                          mutedColor={mutedColor}
                          isDark={isDark}
                        />
                        <View ref={extendSectionRef} testID="extend-section">
                          <ExtendBookingActions
                            borderColor={borderColor}
                            mutedColor={mutedColor}
                            extending={extending}
                            nextBookingTime={
                              runsInto && fmtTimeInZone(runsInto, booking.timezone ?? "UTC")
                            }
                            onExtend={handleExtend}
                          />
                        </View>
                        {emailConfigured && !!booking.customerEmail?.trim() && (
                          <View ref={emailSectionRef} testID="email-section">
                            <EmailGuestForm
                              moveNoticeReady={moveNoticeReady}
                              borderColor={borderColor}
                              mutedColor={mutedColor}
                              isDark={isDark}
                              colors={colors}
                              customerEmail={booking.customerEmail}
                              emailSubject={emailSubject}
                              emailBody={emailBody}
                              emailSending={emailSending}
                              emailResult={emailResult}
                              setEmailSubject={setEmailSubject}
                              setEmailBody={setEmailBody}
                              onSendEmail={handleSendEmail}
                            />
                          </View>
                        )}
                      </View>
                    ) : null}
                    {!editForm.editing && booking.payment && (
                      <BookingPaymentActions
                        payment={booking.payment}
                        busy={settlingPayment}
                        onCharge={() => handlePayment(adminChargeBookingPayment)}
                        onRelease={() => handlePayment(adminReleaseBookingPayment)}
                        borderColor={borderColor}
                        mutedColor={mutedColor}
                      />
                    )}
                  </View>
                </View>

                <BookingActionButtons
                  isCancelled={!!booking.isCancelled}
                  isPast={isPast(booking.date)}
                  uncancelling={uncancelling}
                  deleting={deleting}
                  onUncancel={() => setShowUncancelConfirm(true)}
                  onCancel={() => setShowDeleteConfirm(true)}
                  onPurge={() => setShowPurgeConfirm(true)}
                />
              </>
            )}
          </ScrollView>
        </View>
      </View>

      <ConfirmModal
        visible={!!editForm.capacityWarning}
        title={t("admin.bookings.newBookingModal.overCapacityTitle")}
        message={editForm.capacityWarning ?? ""}
        cancelLabel={t("admin.bookings.goBack")}
        onConfirm={editForm.confirmOverCapacity}
        onCancel={editForm.dismissCapacityWarning}
      />

      <ConfirmModal
        visible={showDeleteConfirm}
        title={t("admin.bookings.cancelBookingTitle")}
        message={t("admin.bookings.detail.cancelBookingConfirmMessage")}
        confirmLabel={t("admin.bookings.cancelBookingTitle")}
        cancelLabel={t("admin.bookings.keep")}
        destructive
        onConfirm={handleDeleteConfirmed}
        onCancel={() => setShowDeleteConfirm(false)}
      />

      <ConfirmModal
        visible={showUncancelConfirm}
        title={t("admin.bookings.detail.restoreBookingTitle")}
        message={t("admin.bookings.detail.restoreBookingConfirm")}
        confirmLabel={t("admin.bookings.detail.restore")}
        cancelLabel={t("admin.bookings.goBack")}
        onConfirm={handleUncancel}
        onCancel={() => setShowUncancelConfirm(false)}
      />

      <ConfirmModal
        visible={showPurgeConfirm}
        title={t("admin.bookings.detail.permanentlyDeleteTitle")}
        message={t("admin.bookings.detail.permanentlyDeleteMessage")}
        confirmLabel={t("admin.bookings.detail.deleteForever")}
        cancelLabel={t("admin.bookings.goBack")}
        destructive
        onConfirm={handlePurgeConfirmed}
        onCancel={() => setShowPurgeConfirm(false)}
      />

      <AlertModal
        visible={!!errorMessage}
        title={t("errors.title")}
        message={errorMessage ?? ""}
        onClose={() => setErrorMessage(null)}
      />
    </Modal>
  );
}
