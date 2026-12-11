package com.salva.project.backend.repository;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.salva.project.backend.domain.TransportRequestTeam;

public interface TransportRequestTeamRepository extends JpaRepository<TransportRequestTeam, UUID> {

	/** Team rows of requests done in a period, for people in the directory. */
	@Query("select t from TransportRequestTeam t join fetch t.transportRequest r join fetch t.person p "
		+ "where r.serviceDate between :start and :end")
	List<TransportRequestTeam> findLinkedInPeriod(@Param("start") LocalDate start, @Param("end") LocalDate end);

	/** Team rows in a period typed as a bare name, not linked to anyone in the directory. */
	@Query("select count(t) from TransportRequestTeam t join t.transportRequest r "
		+ "where t.person is null and r.serviceDate between :start and :end")
	long countUnlinkedInPeriod(@Param("start") LocalDate start, @Param("end") LocalDate end);
}
