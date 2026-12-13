package com.salva.project.backend.domain;

import java.time.Instant;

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
import jakarta.persistence.Table;

/**
 * A message the system prepared. Nothing goes out on its own: an admin reviews it (and may edit
 * the text or the address) and approves it; it is then sent and kept as a record.
 */
@Entity
@Table(name = "notification")
public class Notification {

	public enum Kind {
		/** Monthly request to a team member for their nota fiscal. */
		INVOICE_REQUEST,
		/** A client's transport request was accepted. */
		REQUEST_APPROVED,
		/** A client's transport request was declined. */
		REQUEST_REJECTED,
		/** Internal: medication lots expiring soon. */
		STOCK_EXPIRING,
		/** Internal: medications out of stock or running low. */
		STOCK_LOW,
		/** To a client: a payment is overdue. */
		PAYMENT_REMINDER,
		/** Internal: transports whose team is still to be paid. */
		TEAM_TO_PAY
	}

	public enum Channel {
		EMAIL
	}

	public enum Status {
		PENDING,
		SENT,
		FAILED,
		DISCARDED
	}

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 32)
	private Kind kind;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 16)
	private Channel channel = Channel.EMAIL;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 16)
	private Status status = Status.PENDING;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "person_id")
	private Person person;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "invoice_id")
	private Invoice invoice;

	@Column(name = "recipient_name", nullable = false)
	private String recipientName = "";

	/** E-mail address. */
	@Column(nullable = false)
	private String recipient = "";

	@Column(nullable = false)
	private String subject;

	@Column(nullable = false, length = 5000)
	private String body;

	@Column(length = 1000)
	private String error;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	@Column(name = "reviewed_by")
	private String reviewedBy;

	@Column(name = "sent_at")
	private Instant sentAt;

	@PrePersist
	void onCreate() {
		if (createdAt == null) {
			createdAt = Instant.now();
		}
	}

	public Long getId() { return id; }
	public Kind getKind() { return kind; }
	public void setKind(Kind kind) { this.kind = kind; }
	public Channel getChannel() { return channel; }
	public void setChannel(Channel channel) { this.channel = channel; }
	public Status getStatus() { return status; }
	public void setStatus(Status status) { this.status = status; }
	public Person getPerson() { return person; }
	public void setPerson(Person person) { this.person = person; }
	public Invoice getInvoice() { return invoice; }
	public void setInvoice(Invoice invoice) { this.invoice = invoice; }
	public String getRecipientName() { return recipientName; }
	public void setRecipientName(String recipientName) { this.recipientName = recipientName == null ? "" : recipientName; }
	public String getRecipient() { return recipient; }
	public void setRecipient(String recipient) { this.recipient = recipient == null ? "" : recipient; }
	public String getSubject() { return subject; }
	public void setSubject(String subject) { this.subject = subject; }
	public String getBody() { return body; }
	public void setBody(String body) { this.body = body; }
	public String getError() { return error; }
	public void setError(String error) { this.error = error; }
	public Instant getCreatedAt() { return createdAt; }
	public String getReviewedBy() { return reviewedBy; }
	public void setReviewedBy(String reviewedBy) { this.reviewedBy = reviewedBy; }
	public Instant getSentAt() { return sentAt; }
	public void setSentAt(Instant sentAt) { this.sentAt = sentAt; }
}
