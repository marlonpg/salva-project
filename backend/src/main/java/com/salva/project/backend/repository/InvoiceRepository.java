package com.salva.project.backend.repository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.salva.project.backend.domain.Invoice;

public interface InvoiceRepository extends JpaRepository<Invoice, Long> {

	@Query("select i from Invoice i left join fetch i.person left join fetch i.transportRequest "
		+ "where i.direction = :direction order by i.periodStart desc, i.issuedOn desc, lower(i.personName), i.id desc")
	List<Invoice> findByDirection(@Param("direction") Invoice.Direction direction);

	@Query("select i from Invoice i where i.direction = com.salva.project.backend.domain.Invoice.Direction.FROM_TEAM "
		+ "and i.person.id = :personId and i.periodStart = :periodStart")
	Optional<Invoice> findTeamInvoice(@Param("personId") Long personId, @Param("periodStart") LocalDate periodStart);

	@Query("select i.transportRequest.id from Invoice i where i.direction = com.salva.project.backend.domain.Invoice.Direction.TO_CLIENT "
		+ "and i.transportRequest is not null")
	List<Long> requestIdsWithClientInvoice();
}
