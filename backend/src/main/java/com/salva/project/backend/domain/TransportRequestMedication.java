package com.salva.project.backend.domain;

import java.math.BigDecimal;
import java.util.UUID;

import org.hibernate.annotations.UuidGenerator;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/** A medication (and how much of it) used during a transport. */
@Entity
@Table(name = "transport_request_medication")
public class TransportRequestMedication {

	@Id
	@GeneratedValue
	@UuidGenerator
	private UUID id;

	@ManyToOne(optional = false)
	@JoinColumn(name = "transport_request_id", nullable = false)
	private TransportRequest transportRequest;

	@ManyToOne(optional = false)
	@JoinColumn(name = "medication_id", nullable = false)
	private Medication medication;

	@Column(nullable = false, precision = 12, scale = 2)
	private BigDecimal quantity;

	public UUID getId() { return id; }
	public void setId(UUID id) { this.id = id; }
	public TransportRequest getTransportRequest() { return transportRequest; }
	public void setTransportRequest(TransportRequest transportRequest) { this.transportRequest = transportRequest; }
	public Medication getMedication() { return medication; }
	public void setMedication(Medication medication) { this.medication = medication; }
	public BigDecimal getQuantity() { return quantity; }
	public void setQuantity(BigDecimal quantity) { this.quantity = quantity; }
}
