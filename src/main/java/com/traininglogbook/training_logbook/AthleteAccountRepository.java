package com.traininglogbook.training_logbook;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

// Spring Data JPA repository for AthleteAccount records in H2
public interface AthleteAccountRepository extends JpaRepository<AthleteAccount, Long> {

    Optional<AthleteAccount> findByNameIgnoreCase(String name);

    boolean existsByNameIgnoreCase(String name);
}
