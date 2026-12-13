package com.salva.project.backend.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.salva.project.backend.domain.Invoice;
import com.salva.project.backend.domain.Notification;

public interface NotificationRepository extends JpaRepository<Notification, Long> {

	@Query("select n from Notification n left join fetch n.invoice order by n.createdAt desc, n.id desc")
	List<Notification> findAllNewestFirst();

	@Query("select n from Notification n where n.invoice = :invoice")
	List<Notification> findByInvoice(@Param("invoice") Invoice invoice);

	/** Still waiting for review (pending or failed): a routine refreshes these instead of piling up new ones. */
	@Query("select n from Notification n where n.kind = :kind and n.status in ("
		+ "com.salva.project.backend.domain.Notification.Status.PENDING, com.salva.project.backend.domain.Notification.Status.FAILED)")
	List<Notification> findOpenByKind(@Param("kind") Notification.Kind kind);

	@Query("select count(n) from Notification n where n.status = com.salva.project.backend.domain.Notification.Status.PENDING")
	long countPending();
}
