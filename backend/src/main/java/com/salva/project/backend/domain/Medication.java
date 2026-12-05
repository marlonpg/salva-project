package com.salva.project.backend.domain;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;

/**
 * One purchased batch (lote) of a medication. `quantity` is what was bought;
 * what is left is quantity minus the usage recorded on transport requests.
 */
@Entity
@Table(name = "medication")
public class Medication {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(nullable = false, length = 200)
	private String name;

	@Column(length = 200)
	private String laboratory;

	@Column(name = "batch_number", length = 100)
	private String batchNumber;

	@Column(name = "expiry_date")
	private LocalDate expiryDate;

	@Column(nullable = false, precision = 12, scale = 2)
	private BigDecimal quantity;

	/** un, ml, ampola, comprimido, frasco... */
	@Column(nullable = false, length = 20)
	private String unit;

	@Column(name = "purchase_date")
	private LocalDate purchaseDate;

	@Column(name = "purchase_place", length = 200)
	private String purchasePlace;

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
	public String getName() { return name; }
	public void setName(String name) { this.name = name; }
	public String getLaboratory() { return laboratory; }
	public void setLaboratory(String laboratory) { this.laboratory = laboratory; }
	public String getBatchNumber() { return batchNumber; }
	public void setBatchNumber(String batchNumber) { this.batchNumber = batchNumber; }
	public LocalDate getExpiryDate() { return expiryDate; }
	public void setExpiryDate(LocalDate expiryDate) { this.expiryDate = expiryDate; }
	public BigDecimal getQuantity() { return quantity; }
	public void setQuantity(BigDecimal quantity) { this.quantity = quantity; }
	public String getUnit() { return unit; }
	public void setUnit(String unit) { this.unit = unit; }
	public LocalDate getPurchaseDate() { return purchaseDate; }
	public void setPurchaseDate(LocalDate purchaseDate) { this.purchaseDate = purchaseDate; }
	public String getPurchasePlace() { return purchasePlace; }
	public void setPurchasePlace(String purchasePlace) { this.purchasePlace = purchasePlace; }
}
