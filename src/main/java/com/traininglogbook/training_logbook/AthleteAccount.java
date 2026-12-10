package com.traininglogbook.training_logbook;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDateTime;

// Stores an athlete account (credentials, event group, and personal/weekly goals) in H2
@Entity
@Table(name = "athlete_accounts")
public class AthleteAccount {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String name;

    @JsonIgnore
    @Column(nullable = false)
    private String password;

    private String eventGroup;

    @Column(length = 500)
    private String personalGoal;

    private Double weeklyGoal = 55.0;

    private LocalDateTime createdAt;

    private LocalDateTime updatedAt;

    public AthleteAccount() {
    }

    public AthleteAccount(
            String name,
            String password,
            String eventGroup,
            String personalGoal,
            Double weeklyGoal) {
        this.name = name;
        this.password = password;
        this.eventGroup = eventGroup;
        this.personalGoal = personalGoal;
        this.weeklyGoal = weeklyGoal != null ? weeklyGoal : 55.0;
        this.createdAt = LocalDateTime.now();
        this.updatedAt = LocalDateTime.now();
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getPassword() {
        return password;
    }

    public void setPassword(String password) {
        this.password = password;
    }

    public String getEventGroup() {
        return eventGroup;
    }

    public void setEventGroup(String eventGroup) {
        this.eventGroup = eventGroup;
    }

    public String getPersonalGoal() {
        return personalGoal;
    }

    public void setPersonalGoal(String personalGoal) {
        this.personalGoal = personalGoal;
    }

    public Double getWeeklyGoal() {
        return weeklyGoal;
    }

    public void setWeeklyGoal(Double weeklyGoal) {
        this.weeklyGoal = weeklyGoal;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(LocalDateTime createdAt) {
        this.createdAt = createdAt;
    }

    public LocalDateTime getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(LocalDateTime updatedAt) {
        this.updatedAt = updatedAt;
    }
}
