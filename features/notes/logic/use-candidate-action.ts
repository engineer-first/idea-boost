import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

const HIDE_DELAY_MS = 120;
type Owner = { noteId: string; hide: () => void };
// 操作を出している付箋は、ポインターでもタッチでも同時に 1 枚だけ。別の付箋へ乗ったら
// 前の付箋の表示を待たずに畳み、新しい付箋が即座に引き継ぐ。
const pointerOwners = new WeakMap<Document, Owner>();
const touchOwners = new WeakMap<Document, Owner>();

/**
 * 候補の操作（除外・戻す）のボタンとメニューを、いつ出していつ隠すか。
 * 乗せた・押した・フォーカスのどれでも出し、済んだら付箋へフォーカスを戻して隠す。
 */
export function useCandidateAction({
  noteId,
  excluded,
  available,
  suppressed,
  isSelected,
  isHovered,
  disabled,
  pending,
  noteRef,
  surfaceRef,
  onAction,
  onDismiss,
}: {
  noteId: string;
  excluded: boolean | undefined;
  /** この付箋を除外できる（除外した付箋なら、戻せる）か。 */
  available: boolean;
  /** 動かしている間など、出す合図があっても見せないか。 */
  suppressed: boolean;
  isSelected: boolean;
  /** 付箋の外の当たり判定（採用の道具）で、この付箋の上にいるか。 */
  isHovered: boolean;
  disabled: boolean;
  pending: boolean;
  noteRef: RefObject<HTMLDivElement | null>;
  /** 付箋を選ぶ・動かす面。操作の後にフォーカスを戻す。 */
  surfaceRef: RefObject<HTMLButtonElement | null>;
  onAction: () => void;
  onDismiss: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [shownByTouch, setShownByTouch] = useState(false);
  const [shownByPointer, setShownByPointer] = useState(false);
  const [shownByFocus, setShownByFocus] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuItemRef = useRef<HTMLButtonElement>(null);
  const pointerOwnerDocumentRef = useRef<Document | null>(null);
  const touchOwnerDocumentRef = useRef<Document | null>(null);
  const pointerHideTimeoutRef = useRef<number | null>(null);
  const focusHideTimeoutRef = useRef<number | null>(null);
  // 操作を済ませたときポインターが付箋の上に残っていた。乗り直すまで、乗った合図では出さない。
  const pointerShowSuppressedRef = useRef(false);
  // 操作を済ませた後に付箋へ戻すフォーカスでは、ボタンを出さない。
  const silentSurfaceFocusRef = useRef(false);
  const cancelPointerHide = useCallback(() => {
    if (pointerHideTimeoutRef.current === null) return;
    window.clearTimeout(pointerHideTimeoutRef.current);
    pointerHideTimeoutRef.current = null;
  }, []);

  const hideByPointer = useCallback(() => {
    cancelPointerHide();
    setShownByPointer(false);
  }, [cancelPointerHide]);

  const claimPointer = useCallback((): boolean => {
    const ownerDocument = noteRef.current?.ownerDocument;
    if (!ownerDocument) return false;
    const currentOwner = pointerOwners.get(ownerDocument);
    if (currentOwner !== undefined && currentOwner.noteId !== noteId) {
      currentOwner.hide();
    }
    pointerOwners.set(ownerDocument, {
      noteId: noteId,
      hide: hideByPointer,
    });
    pointerOwnerDocumentRef.current = ownerDocument;
    return true;
  }, [hideByPointer, noteId, noteRef]);

  const releasePointer = useCallback(() => {
    const ownerDocument =
      pointerOwnerDocumentRef.current ?? noteRef.current?.ownerDocument;
    if (ownerDocument && pointerOwners.get(ownerDocument)?.noteId === noteId) {
      pointerOwners.delete(ownerDocument);
    }
    pointerOwnerDocumentRef.current = null;
  }, [noteId, noteRef]);

  const hideByTouch = useCallback(() => {
    setShownByTouch(false);
  }, []);

  const releaseTouch = useCallback(() => {
    const ownerDocument =
      touchOwnerDocumentRef.current ?? noteRef.current?.ownerDocument;
    if (ownerDocument && touchOwners.get(ownerDocument)?.noteId === noteId) {
      touchOwners.delete(ownerDocument);
    }
    touchOwnerDocumentRef.current = null;
  }, [noteId, noteRef]);

  const showByTouch = useCallback(() => {
    const ownerDocument = noteRef.current?.ownerDocument;
    if (!ownerDocument) return;
    const currentOwner = touchOwners.get(ownerDocument);
    if (currentOwner?.noteId !== noteId) currentOwner?.hide();
    touchOwners.set(ownerDocument, {
      hide: hideByTouch,
      noteId: noteId,
    });
    touchOwnerDocumentRef.current = ownerDocument;
    setShownByTouch(true);
  }, [hideByTouch, noteId, noteRef]);

  const showByPointer = useCallback(() => {
    if (pointerShowSuppressedRef.current) return;
    cancelPointerHide();
    claimPointer();
    setShownByPointer(true);
  }, [cancelPointerHide, claimPointer]);

  const hideByPointerSoon = useCallback(() => {
    cancelPointerHide();
    pointerHideTimeoutRef.current = window.setTimeout(() => {
      setShownByPointer(false);
      releasePointer();
      pointerHideTimeoutRef.current = null;
    }, HIDE_DELAY_MS);
  }, [cancelPointerHide, releasePointer]);

  const wasHoveredRef = useRef(false);
  const isPointerOverButtonRef = useRef(false);
  useEffect(() => {
    const wasHovered = wasHoveredRef.current;
    wasHoveredRef.current = isHovered;
    if (isHovered) showByPointer();
    else if (wasHovered) {
      pointerShowSuppressedRef.current = false;
      // 当たり判定から除外ボタンへ移ったときは、ボタン側の hover を優先して消さない。
      if (!isPointerOverButtonRef.current) hideByPointerSoon();
    }
  }, [isHovered, showByPointer, hideByPointerSoon]);

  useEffect(() => {
    if (!shownByFocus) return;
    const ownerDocument = noteRef.current?.ownerDocument;
    if (!ownerDocument) return;
    // 前面順のDOM移動でblurが届かない場合も、実際の次のfocusに追従する。
    const handleFocusIn = (event: FocusEvent) => {
      if (
        event.target !== surfaceRef.current &&
        event.target !== buttonRef.current
      )
        setShownByFocus(false);
    };
    ownerDocument.addEventListener("focusin", handleFocusIn);
    return () => ownerDocument.removeEventListener("focusin", handleFocusIn);
  }, [shownByFocus, noteRef, surfaceRef]);

  // タッチやフォーカスで出したボタンは、付箋とボタンの外を押したら隠す。
  // タッチでは、ほかを押してもフォーカスが動かない端末がある。
  useEffect(() => {
    if (!shownByTouch && !shownByFocus) return;
    const ownerDocument = noteRef.current?.ownerDocument;
    if (!ownerDocument) return;
    const hideOnOutsidePress = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Element &&
        (noteRef.current?.contains(target) ||
          target.closest("[data-candidate-action], [data-candidate-menu]"))
      )
        return;
      setShownByFocus(false);
      hideByTouch();
      releaseTouch();
    };
    ownerDocument.addEventListener("pointerdown", hideOnOutsidePress, true);
    return () =>
      ownerDocument.removeEventListener(
        "pointerdown",
        hideOnOutsidePress,
        true,
      );
  }, [hideByTouch, shownByFocus, shownByTouch, releaseTouch, noteRef]);

  const cancelFocusHide = useCallback(() => {
    if (focusHideTimeoutRef.current === null) return;
    window.clearTimeout(focusHideTimeoutRef.current);
    focusHideTimeoutRef.current = null;
  }, []);

  const hideByFocusSoon = useCallback(() => {
    cancelFocusHide();
    focusHideTimeoutRef.current = window.setTimeout(() => {
      const activeElement = document.activeElement;
      if (
        activeElement !== surfaceRef.current &&
        activeElement !== buttonRef.current
      ) {
        setShownByFocus(false);
      }
      focusHideTimeoutRef.current = null;
    }, 0);
  }, [cancelFocusHide, surfaceRef]);

  useEffect(() => {
    if (menuOpen) menuItemRef.current?.focus();
  }, [menuOpen]);

  useEffect(() => {
    if (available) return;
    // ボタンごと外れると pointerleave が届かないので、ボタン上の印もここで外す。
    isPointerOverButtonRef.current = false;
    cancelPointerHide();
    setShownByPointer(false);
    releasePointer();
  }, [available, cancelPointerHide, releasePointer]);

  useEffect(() => {
    if (excluded || available) return;
    hideByTouch();
    releaseTouch();
  }, [available, hideByTouch, excluded, releaseTouch]);

  useEffect(
    () => () => {
      cancelPointerHide();
      cancelFocusHide();
      releasePointer();
      releaseTouch();
    },
    [cancelFocusHide, cancelPointerHide, releasePointer, releaseTouch],
  );

  // どの出し方（乗せた・押した・フォーカス）で出ていても、この付箋のボタンを隠す。
  function hide() {
    hideByTouch();
    releaseTouch();
    hideByPointer();
    releasePointer();
    isPointerOverButtonRef.current = false;
    cancelFocusHide();
    setShownByFocus(false);
  }

  function isOverlayFocused(): boolean {
    const active = document.activeElement;
    return (
      active !== null &&
      (active === buttonRef.current || active === menuItemRef.current)
    );
  }

  // ボタンを出さずに、フォーカスを付箋へ戻す。
  function focusSurfaceSilently() {
    silentSurfaceFocusRef.current = true;
    surfaceRef.current?.focus({ preventScroll: true });
    silentSurfaceFocusRef.current = false;
  }

  function press(event: React.MouseEvent<HTMLElement>) {
    const fromMenu = menuOpen;
    setMenuOpen(false);
    if (disabled || pending) return;
    // Enter・Space で押したときの click は detail が 0。
    if (event.detail === 0) {
      // キーボードでは、フォーカスのあるボタンを出したままにする（続けて戻せる）。
      // メニューは閉じるので、フォーカスを付箋へ戻す。
      if (fromMenu) surfaceRef.current?.focus({ preventScroll: true });
    } else {
      // マウス・タッチでは、済んだらボタンを隠し、付箋の選択も外す。
      hide();
      const rect = noteRef.current?.getBoundingClientRect();
      // ボタンが付箋に重なる位置にあったときは、消えた直後に付箋へ乗った合図が届く。
      // ポインターが付箋を出て乗り直すまで、出し直さない。
      pointerShowSuppressedRef.current =
        rect !== undefined &&
        event.clientX >= rect.left &&
        event.clientX < rect.right &&
        event.clientY >= rect.top &&
        event.clientY < rect.bottom;
      onDismiss();
      // 隠れたボタン・閉じるメニューにフォーカスを残さない。
      if (isOverlayFocused()) focusSurfaceSilently();
    }
    onAction();
  }

  return {
    available,
    disabled,
    pending,
    /** ボタンが見えているか。見えていない間も、Tab で移れるよう部品は置いておく。 */
    visible:
      !suppressed &&
      (isSelected || shownByTouch || shownByPointer || shownByFocus),
    shownByTouch,
    menuOpen,
    buttonRef,
    menuItemRef,
    openMenu: () => setMenuOpen(true),
    closeMenu: () => {
      setMenuOpen(false);
      surfaceRef.current?.focus({ preventScroll: true });
    },
    hide,
    showByTouch,
    press,
    /** Esc で隠し、フォーカスは付箋へ戻す（Tab でまた出せる）。 */
    dismiss: () => {
      hide();
      focusSurfaceSilently();
      onDismiss();
    },
    /** 付箋の面に乗せた・フォーカスした合図。 */
    surface: {
      onPointerEnter: showByPointer,
      onPointerLeave: () => {
        pointerShowSuppressedRef.current = false;
        hideByPointerSoon();
      },
      /** 操作を済ませた後に戻したフォーカスなら、ボタンを出し直さずに false を返す。 */
      onFocus: (): boolean => {
        if (silentSurfaceFocusRef.current) return false;
        cancelFocusHide();
        setShownByFocus(true);
        return true;
      },
      onBlur: hideByFocusSoon,
    },
    /** ボタンに乗せた・フォーカスした合図。 */
    button: {
      onPointerEnter: () => {
        isPointerOverButtonRef.current = true;
        cancelPointerHide();
        claimPointer();
        setShownByPointer(true);
      },
      onPointerLeave: () => {
        isPointerOverButtonRef.current = false;
        hideByPointerSoon();
      },
      onFocus: () => {
        cancelFocusHide();
        setShownByFocus(true);
      },
      onBlur: hideByFocusSoon,
    },
  };
}

export type CandidateAction = ReturnType<typeof useCandidateAction>;
