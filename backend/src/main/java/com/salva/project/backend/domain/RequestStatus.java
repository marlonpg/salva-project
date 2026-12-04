package com.salva.project.backend.domain;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;

/** A transport-request status, managed by the team in the app (not hard-coded). */
@Entity
@Table(name = "request_status")
public class RequestStatus {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	/** Stable key stored on each request. Generated once from the label and never changed. */
	@Column(nullable = false, unique = true, length = 64, updatable = false)
	private String code;

	@Column(nullable = false, length = 100)
	private String label;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 32)
	private StatusKind kind;

	/** Badge color: ok, warn, bad, info, neutral. */
	@Column(nullable = false, length = 16)
	private String tone;

	@Column(name = "sort_order", nullable = false)
	private int sortOrder;

	@Column(nullable = false)
	private boolean active = true;

	/** Spreadsheet values that map to this status on CSV import, one per line. */
	@Column(name = "import_aliases", length = 1000)
	private String importAliases;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	@PrePersist
	void onCreate() {
		Instant now = Instant.now();
		if (createdAt == null) {
			createdAt = now;
		}
		updatedAt = now;
	}

	@PreUpdate
	void onUpdate() {
		updatedAt = Instant.now();
	}

	public Long getId() { return id; }
	public String getCode() { return code; }
	public void setCode(String code) { this.code = code; }
	public String getLabel() { return label; }
	public void setLabel(String label) { this.label = label; }
	public StatusKind getKind() { return kind; }
	public void setKind(StatusKind kind) { this.kind = kind; }
	public String getTone() { return tone; }
	public void setTone(String tone) { this.tone = tone; }
	public int getSortOrder() { return sortOrder; }
	public void setSortOrder(int sortOrder) { this.sortOrder = sortOrder; }
	public boolean isActive() { return active; }
	public void setActive(boolean active) { this.active = active; }
	public String getImportAliases() { return importAliases; }
	public void setImportAliases(String importAliases) { this.importAliases = importAliases; }
}
