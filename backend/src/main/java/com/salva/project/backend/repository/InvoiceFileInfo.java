package com.salva.project.backend.repository;

import java.time.Instant;

/** An invoice file's details, without its content. */
public record InvoiceFileInfo(Long id, Long invoiceId, String fileName, String contentType, long sizeBytes, Instant uploadedAt) {
}
