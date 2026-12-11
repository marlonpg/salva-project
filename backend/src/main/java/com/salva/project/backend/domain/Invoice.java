package com.salva.project.backend.domain;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;

/**
 * A nota fiscal: either one a team member owes us for a month of work (FROM_TEAM), or one we
 * issued to a client for a request (TO_CLIENT). Its PDF/XML live in {@link InvoiceFile}.
 */
@Entity
@Table(name = "invoice")
public class Invoice {

	public enum Direction {
		FROM_TEAM,
		TO_CLIENT
	}

	public enum Status {
		/** FROM_TEAM: prepared, the request to the person is waiting for approval. */
		PENDING,
		/** FROM_TEAM: the request was sent; waiting for the person's invoice. */
		REQUESTED,
		/** FROM_TEAM: we have the person's invoice. */
		RECEIVED,
		/** TO_CLIENT: we issued it. */
		ISSUED
	}

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 16)
	private Direction direction;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 16)
	private Status status;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "person_id")
	private Person person;

	@Column(name = "person_name", nullable = false)
	private String personName = "";

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "transport_request_id")
	private TransportRequest transportRequest;

	@Column(name = "period_start")
	private LocalDate periodStart;

	@Column(name = "period_end")
	private LocalDate periodEnd;

	@Column(name = "transport_count", nullable = false)
	private int transportCount;

	@Column(nullable = false, precision = 15, scale = 2)
	private BigDecimal amount = BigDecimal.ZERO;

	@Column(length = 64)
	private String number;

	@Column(name = "issued_on")
	private LocalDate issuedOn;

	@Column(length = 1000)
	private String notes;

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
	public Direction getDirection() { return direction; }
	public void setDirection(Direction direction) { this.direction = direction; }
	public Status getStatus() { return status; }
	public void setStatus(Status status) { this.status = status; }
	public Person getPerson() { return person; }
	public void setPerson(Person person) { this.person = person; }
	public String getPersonName() { return personName; }
	public void setPersonName(String personName) { this.personName = personName == null ? "" : personName; }
	public TransportRequest getTransportRequest() { return transportRequest; }
	public void setTransportRequest(TransportRequest transportRequest) { this.transportRequest = transportRequest; }
	public LocalDate getPeriodStart() { return periodStart; }
	public void setPeriodStart(LocalDate periodStart) { this.periodStart = periodStart; }
	public LocalDate getPeriodEnd() { return periodEnd; }
	public void setPeriodEnd(LocalDate periodEnd) { this.periodEnd = periodEnd; }
	public int getTransportCount() { return transportCount; }
	public void setTransportCount(int transportCount) { this.transportCount = transportCount; }
	public BigDecimal getAmount() { return amount; }
	public void setAmount(BigDecimal amount) { this.amount = amount == null ? BigDecimal.ZERO : amount; }
	public String getNumber() { return number; }
	public void setNumber(String number) { this.number = number; }
	public LocalDate getIssuedOn() { return issuedOn; }
	public void setIssuedOn(LocalDate issuedOn) { this.issuedOn = issuedOn; }
	public String getNotes() { return notes; }
	public void setNotes(String notes) { this.notes = notes; }
	public Instant getCreatedAt() { return createdAt; }
	public Instant getUpdatedAt() { return updatedAt; }
}
