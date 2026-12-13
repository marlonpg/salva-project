package com.salva.project.backend.domain;

import java.time.Instant;
import java.time.LocalDate;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

/** A day the team does not take new transport requests (holiday, no team available...). */
@Entity
@Table(name = "blocked_date")
public class BlockedDate {

	/** Column is not called "day": that is a reserved word in H2. */
	@Id
	@Column(name = "blocked_on")
	private LocalDate day;

	/** Internal note; clients only see that the day is unavailable. */
	@Column(length = 200)
	private String reason;

	@Column(name = "created_by", length = 255)
	private String createdBy;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	@PrePersist
	void onCreate() {
		if (createdAt == null) {
			createdAt = Instant.now();
		}
	}

	public LocalDate getDay() { return day; }
	public void setDay(LocalDate day) { this.day = day; }
	public String getReason() { return reason; }
	public void setReason(String reason) { this.reason = reason; }
	public String getCreatedBy() { return createdBy; }
	public void setCreatedBy(String createdBy) { this.createdBy = createdBy; }
	public Instant getCreatedAt() { return createdAt; }
}
