package com.salva.project.backend.repository;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.salva.project.backend.domain.InvoiceFile;

public interface InvoiceFileRepository extends JpaRepository<InvoiceFile, Long> {

	@Query("select new com.salva.project.backend.repository.InvoiceFileInfo("
		+ "f.id, f.invoice.id, f.fileName, f.contentType, f.sizeBytes, f.uploadedAt) "
		+ "from InvoiceFile f where f.invoice.id in :invoiceIds order by f.uploadedAt")
	List<InvoiceFileInfo> infoFor(@Param("invoiceIds") Collection<Long> invoiceIds);
}
