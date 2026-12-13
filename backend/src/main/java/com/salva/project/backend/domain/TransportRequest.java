package com.salva.project.backend.domain;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;

import org.hibernate.annotations.BatchSize;

import jakarta.persistence.CascadeType;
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
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;

@Entity
@Table(name = "transport_request")
public class TransportRequest {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	/** Code of a {@link RequestStatus}. */
	@Column(nullable = false, length = 64)
	private String status;

	@Column(nullable = false, length = 500)
	private String description;

	@Column(nullable = false)
	private String requester;

	/** The directory entry; `requester`/`requesterIdNumber`/`requesterEmail` keep a copy of its details. */
	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "requester_person_id")
	private Person requesterPerson;

	@Column(name = "requester_id_number", nullable = false, length = 64)
	private String requesterIdNumber;

	@Column(name = "requester_email", nullable = false)
	private String requesterEmail;

	@Column(name = "service_date", nullable = false)
	private LocalDate serviceDate;

	/** Preferred or agreed time of the transport; optional. */
	@Column(name = "service_time")
	private LocalTime serviceTime;

	@Column(name = "pickup_address", length = 500)
	private String pickupAddress;

	@Column(name = "destination_address", length = 500)
	private String destinationAddress;

	@Column(name = "patient_name", length = 120)
	private String patientName;

	@Column(name = "patient_species", length = 60)
	private String patientSpecies;

	/** When the team of this transport was paid (everyone at once); null = still to pay. */
	@Column(name = "team_paid_on")
	private LocalDate teamPaidOn;

	/** Null for transports the team created; set for those a client asked for (see {@link Approval}). */
	@Enumerated(EnumType.STRING)
	@Column(length = 16)
	private Approval approval;

	/** Why it was declined, shown to the client. */
	@Column(name = "approval_note", length = 500)
	private String approvalNote;

	/** How to reach whoever asked for it (WhatsApp or e-mail). */
	@Column(length = 255)
	private String contact;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	@Column(nullable = false, precision = 15, scale = 2)
	private BigDecimal amount;

	@Column(nullable = false, precision = 15, scale = 2)
	private BigDecimal tax;

	@Column(name = "extra_cost", nullable = false, precision = 15, scale = 2)
	private BigDecimal extraCost = BigDecimal.ZERO;

	@OneToMany(mappedBy = "transportRequest", cascade = CascadeType.ALL, orphanRemoval = true)
	private List<TransportRequestTeam> team = new ArrayList<>();

	/** Loaded in batches: a second fetch-joined list would clash with `team` (multiple bag fetch). */
	@OneToMany(mappedBy = "transportRequest", cascade = CascadeType.ALL, orphanRemoval = true)
	@BatchSize(size = 200)
	private List<TransportRequestMedication> medications = new ArrayList<>();

	@OneToMany(mappedBy = "transportRequest", cascade = CascadeType.ALL, orphanRemoval = true)
	@BatchSize(size = 200)
	@OrderBy("paidOn ASC")
	private List<TransportRequestPayment> payments = new ArrayList<>();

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

	public Long getId() {
		return id;
	}

	public void setId(Long id) {
		this.id = id;
	}

	public String getStatus() {
		return status;
	}

	public void setStatus(String status) {
		this.status = status;
	}

	public String getDescription() {
		return description;
	}

	public void setDescription(String description) {
		this.description = description;
	}

	public String getRequester() {
		return requester;
	}

	public void setRequester(String requester) {
		this.requester = requester;
	}

	public String getRequesterIdNumber() {
		return requesterIdNumber;
	}

	public void setRequesterIdNumber(String requesterIdNumber) {
		this.requesterIdNumber = requesterIdNumber;
	}

	public String getRequesterEmail() {
		return requesterEmail;
	}

	public void setRequesterEmail(String requesterEmail) {
		this.requesterEmail = requesterEmail;
	}

	public LocalDate getServiceDate() {
		return serviceDate;
	}

	public void setServiceDate(LocalDate serviceDate) {
		this.serviceDate = serviceDate;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public void setCreatedAt(Instant createdAt) {
		this.createdAt = createdAt;
	}

	public Instant getUpdatedAt() {
		return updatedAt;
	}

	public void setUpdatedAt(Instant updatedAt) {
		this.updatedAt = updatedAt;
	}

	public BigDecimal getAmount() {
		return amount;
	}

	public void setAmount(BigDecimal amount) {
		this.amount = amount;
	}

	public BigDecimal getTax() {
		return tax;
	}

	public void setTax(BigDecimal tax) {
		this.tax = tax;
	}

	public BigDecimal getExtraCost() {
		return extraCost;
	}

	public void setExtraCost(BigDecimal extraCost) {
		this.extraCost = extraCost != null ? extraCost : BigDecimal.ZERO;
	}

	public List<TransportRequestTeam> getTeam() {
		return team;
	}

	public void setTeam(List<TransportRequestTeam> team) {
		this.team.clear();
		if (team == null) {
			return;
		}
		for (TransportRequestTeam member : team) {
			addTeamMember(member);
		}
	}

	public void addTeamMember(TransportRequestTeam member) {
		member.setTransportRequest(this);
		this.team.add(member);
	}

	public Person getRequesterPerson() {
		return requesterPerson;
	}

	public void setRequesterPerson(Person requesterPerson) {
		this.requesterPerson = requesterPerson;
	}

	public List<TransportRequestPayment> getPayments() {
		return payments;
	}

	public void setPayments(List<TransportRequestPayment> payments) {
		this.payments.clear();
		if (payments == null) {
			return;
		}
		for (TransportRequestPayment payment : payments) {
			payment.setTransportRequest(this);
			this.payments.add(payment);
		}
	}

	public List<TransportRequestMedication> getMedications() {
		return medications;
	}

	public void setMedications(List<TransportRequestMedication> medications) {
		this.medications.clear();
		if (medications == null) {
			return;
		}
		for (TransportRequestMedication usage : medications) {
			usage.setTransportRequest(this);
			this.medications.add(usage);
		}
	}
	public LocalTime getServiceTime() {
		return serviceTime;
	}

	public void setServiceTime(LocalTime serviceTime) {
		this.serviceTime = serviceTime;
	}

	public String getPickupAddress() {
		return pickupAddress;
	}

	public void setPickupAddress(String pickupAddress) {
		this.pickupAddress = pickupAddress;
	}

	public String getDestinationAddress() {
		return destinationAddress;
	}

	public void setDestinationAddress(String destinationAddress) {
		this.destinationAddress = destinationAddress;
	}

	public String getPatientName() {
		return patientName;
	}

	public void setPatientName(String patientName) {
		this.patientName = patientName;
	}

	public String getPatientSpecies() {
		return patientSpecies;
	}

	public void setPatientSpecies(String patientSpecies) {
		this.patientSpecies = patientSpecies;
	}

	public String getContact() {
		return contact;
	}

	public void setContact(String contact) {
		this.contact = contact;
	}
	public Approval getApproval() {
		return approval;
	}

	public void setApproval(Approval approval) {
		this.approval = approval;
	}

	public String getApprovalNote() {
		return approvalNote;
	}

	public void setApprovalNote(String approvalNote) {
		this.approvalNote = approvalNote;
	}

	public LocalDate getTeamPaidOn() {
		return teamPaidOn;
	}

	public void setTeamPaidOn(LocalDate teamPaidOn) {
		this.teamPaidOn = teamPaidOn;
	}
}
