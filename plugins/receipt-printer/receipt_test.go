package main

import (
	"bytes"
	"strings"
	"testing"
)

func TestReceiptSanitizesAccentsAndWraps(t *testing.T) {
	out := printable("Café René — Ñoño\r\nLine 2")
	if !strings.Contains(out, "Cafe Rene ? Nono\nLine 2") {
		t.Fatalf("unexpected printable output: %q", out)
	}

	lines := wrap("Quiet table near the sunny window please", 16)
	for _, l := range lines {
		if len(l) > 16 {
			t.Fatalf("line exceeded width 16: %q", l)
		}
	}
}

func TestReceiptIncludesCutCommandWhenEnabled(t *testing.T) {
	withCut := receipt("NEW RESERVATION\nBistro\n---\nGuests: 2", printer{PaperWidthMM: 80, Cut: true})
	withoutCut := receipt("NEW RESERVATION\nBistro\n---\nGuests: 2", printer{PaperWidthMM: 58, Cut: false})

	cutSeq := []byte{0x1d, 0x56, 66, 0}
	if !bytes.Contains(withCut, cutSeq) {
		t.Fatal("expected partial-cut sequence when cut=true")
	}
	if bytes.Contains(withoutCut, cutSeq) {
		t.Fatal("did not expect partial-cut sequence when cut=false")
	}
}

func TestPreviewCommandGeneratesHtml(t *testing.T) {
	var buf bytes.Buffer
	if err := previewCommand(&buf, "80"); err != nil {
		t.Fatalf("preview 80 failed: %v", err)
	}
	if !strings.Contains(buf.String(), "Offline preview — 80 mm") {
		t.Fatalf("unexpected preview output: %s", buf.String())
	}
	if err := previewCommand(&buf, "72"); err == nil {
		t.Fatal("expected error for invalid preview width")
	}
}
