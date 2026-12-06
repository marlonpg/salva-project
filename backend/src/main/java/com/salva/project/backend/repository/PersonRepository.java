package com.salva.project.backend.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.salva.project.backend.domain.Person;

public interface PersonRepository extends JpaRepository<Person, Long> {

	@Query("select p from Person p order by lower(p.name)")
	List<Person> findAllOrdered();

	@Query("select p from Person p where lower(p.name) = lower(:name)")
	Optional<Person> findByNameIgnoreCase(@Param("name") String name);

	@Query("select p from Person p where lower(p.email) = lower(:email) order by p.id")
	List<Person> findByEmailIgnoreCase(@Param("email") String email);

	@Query("select count(r) from TransportRequest r where r.requesterPerson.id = :id")
	long countAsRequester(@Param("id") Long id);

	@Query("select count(t) from TransportRequestTeam t where t.person.id = :id")
	long countAsTeamMember(@Param("id") Long id);

	/** Requests keep a copy of the requester's details; a rename/correction updates the copies too. */
	@Modifying
	@Query("update TransportRequest r set r.requester = :name where r.requesterPerson.id = :id")
	int renameOnRequests(@Param("id") Long id, @Param("name") String name);

	@Modifying
	@Query("update TransportRequestTeam t set t.personName = :name where t.person.id = :id")
	int renameOnTeams(@Param("id") Long id, @Param("name") String name);

	@Modifying
	@Query("update TransportRequest r set r.requesterIdNumber = :value "
		+ "where r.requesterPerson.id = :id and (r.requesterIdNumber = '' or r.requesterIdNumber = :previous)")
	int updateDocumentOnRequests(@Param("id") Long id, @Param("previous") String previous, @Param("value") String value);

	@Modifying
	@Query("update TransportRequest r set r.requesterEmail = :value "
		+ "where r.requesterPerson.id = :id and (r.requesterEmail = '' or r.requesterEmail = :previous)")
	int updateEmailOnRequests(@Param("id") Long id, @Param("previous") String previous, @Param("value") String value);
}
