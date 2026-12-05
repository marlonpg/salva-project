package com.salva.project.backend.repository;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.salva.project.backend.domain.TransportRequestMedication;

public interface TransportRequestMedicationRepository extends JpaRepository<TransportRequestMedication, UUID> {

	/** Every usage with its request loaded, for the stock page. */
	@Query("select u from TransportRequestMedication u join fetch u.transportRequest r join fetch u.medication m")
	List<TransportRequestMedication> findAllWithRequest();

	/** Total used of a medication, ignoring one request (the one being edited; -1 for none); null when unused. */
	@Query("select sum(u.quantity) from TransportRequestMedication u "
		+ "where u.medication.id = :medicationId and u.transportRequest.id <> :excludeRequestId")
	BigDecimal sumUsed(@Param("medicationId") Long medicationId, @Param("excludeRequestId") Long excludeRequestId);

	long countByMedicationId(Long medicationId);
}
