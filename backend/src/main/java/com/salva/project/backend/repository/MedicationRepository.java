package com.salva.project.backend.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.salva.project.backend.domain.Medication;

public interface MedicationRepository extends JpaRepository<Medication, Long> {
	List<Medication> findAllByOrderByNameAscExpiryDateAsc();
}
