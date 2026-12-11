package com.salva.project.backend.domain;

import java.time.Instant;

import jakarta.persistence.Basic;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Lob;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

/** A file attached to an invoice (usually its PDF and XML). */
@Entity
@Table(name = "invoice_file")
public class InvoiceFile {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "invoice_id", nullable = false)
	private Invoice invoice;

	@Column(name = "file_name", nullable = false)
	private String fileName;

	@Column(name = "content_type", nullable = false, length = 128)
	private String contentType;

	@Column(name = "size_bytes", nullable = false)
	private long sizeBytes;

	@Lob
	@Basic(fetch = FetchType.LAZY)
	@Column(nullable = false)
	private byte[] content;

	@Column(name = "uploaded_at", nullable = false)
	private Instant uploadedAt;

	@PrePersist
	void onCreate() {
		if (uploadedAt == null) {
			uploadedAt = Instant.now();
		}
	}

	public Long getId() { return id; }
	public Invoice getInvoice() { return invoice; }
	public void setInvoice(Invoice invoice) { this.invoice = invoice; }
	public String getFileName() { return fileName; }
	public void setFileName(String fileName) { this.fileName = fileName; }
	public String getContentType() { return contentType; }
	public void setContentType(String contentType) { this.contentType = contentType; }
	public long getSizeBytes() { return sizeBytes; }
	public void setSizeBytes(long sizeBytes) { this.sizeBytes = sizeBytes; }
	public byte[] getContent() { return content; }
	public void setContent(byte[] content) { this.content = content; }
	public Instant getUploadedAt() { return uploadedAt; }
}
